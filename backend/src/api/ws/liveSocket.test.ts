import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { io as connect, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@chess/shared';
import { buildServer, type App } from '../http/server.ts';
import { MemoryPubSub, MemoryStore } from '../../store/memoryStore.ts';
import { emptyGame, round } from '../../test/fixtures.ts';
import { roomForChannel } from './liveSocket.ts';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: App;
let client: Client;
let store: MemoryStore;
let pubsub: MemoryPubSub;

beforeEach(async () => {
  store = new MemoryStore();
  pubsub = new MemoryPubSub();
  app = await buildServer({
    env: { NODE_ENV: 'test', WEB_ORIGIN: ['http://localhost:5173'] },
    logger: pino({ level: 'silent' }),
    store,
    pubsub,
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.server.address() as AddressInfo;
  client = connect(`http://127.0.0.1:${port}/live`, { transports: ['websocket'] });
  await new Promise<void>((resolve) => client.on('connect', resolve));
});

afterEach(async () => {
  client.close();
  await app.close();
});

describe('live socket', () => {
  it('acks game:subscribe with the current ply and forwards bus events to the room', async () => {
    await store.setGame({ ...emptyGame('g_1') });
    const ack = await client.emitWithAck('game:subscribe', { gameId: 'g_1' });
    expect(ack).toEqual({ ok: true, ply: 0 });

    const received = new Promise((resolve) => client.on('game:end', resolve));
    await pubsub.publish('live:game:g_1', {
      event: 'game:end',
      payload: { gameId: 'g_1', result: '1-0' },
    });
    expect(await received).toEqual({ gameId: 'g_1', result: '1-0' });
  });

  it('rejects unknown games and bad payloads', async () => {
    expect(await client.emitWithAck('game:subscribe', { gameId: 'nope' })).toEqual({
      ok: false,
      error: 'GAME_NOT_FOUND',
    });
    expect(
      await client.emitWithAck('game:subscribe', { gameId: '' } as { gameId: string }),
    ).toEqual({ ok: false, error: 'BAD_REQUEST' });
  });

  it('does not deliver events for games the client did not subscribe to', async () => {
    await store.setGame(emptyGame('g_1'));
    await client.emitWithAck('game:subscribe', { gameId: 'g_1' });
    const got: string[] = [];
    client.on('game:end', (e) => got.push(e.gameId));
    await pubsub.publish('live:game:g_2', { event: 'game:end', payload: { gameId: 'g_2' } });
    await pubsub.publish('live:game:g_1', { event: 'game:end', payload: { gameId: 'g_1' } });
    await new Promise((r) => setTimeout(r, 100));
    expect(got).toEqual(['g_1']);
  });

  it('caps subscriptions per socket', async () => {
    for (let i = 0; i < 21; i++) await store.setGame(emptyGame(`g_${i}`));
    const acks = [];
    for (let i = 0; i < 21; i++) {
      acks.push(await client.emitWithAck('game:subscribe', { gameId: `g_${i}` }));
    }
    expect(acks.filter((a) => a.ok)).toHaveLength(20);
    expect(acks.at(-1)).toEqual({ ok: false, error: 'TOO_MANY_SUBSCRIPTIONS' });
  });

  it('delivers home updates after home:subscribe', async () => {
    expect(await client.emitWithAck('home:subscribe', {})).toEqual({ ok: true });
    const received = new Promise((resolve) => client.on('home:update', resolve));
    await pubsub.publish('live:home', { event: 'home:update', payload: { featured: [] } });
    expect(await received).toEqual({ featured: [] });
  });
});

describe('roomForChannel', () => {
  it.each([
    ['live:home', 'home'],
    ['live:game:abc', 'game:abc'],
    ['live:round:r1', 'round:r1'],
    ['live:events', null],
    ['other', null],
  ])('%s → %s', (channel, room) => {
    expect(roomForChannel(channel)).toBe(room);
  });

  it('round:subscribe joins the round room and receives round:board', async () => {
    expect(await client.emitWithAck('round:subscribe', { roundId: 'r_1' })).toEqual({
      ok: false,
      error: 'ROUND_NOT_FOUND',
    });
    await store.setRound(round());
    expect(await client.emitWithAck('round:subscribe', { roundId: 'r_1' })).toEqual({ ok: true });
    const received = new Promise((resolve) => client.on('round:board', resolve));
    await pubsub.publish('live:round:r_1', {
      event: 'round:board',
      payload: { roundId: 'r_1', boards: [] },
    });
    expect(await received).toEqual({ roundId: 'r_1', boards: [] });
    expect(roomForChannel('live:round:r_1')).toBe('round:r_1');
  });
});
