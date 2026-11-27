import { afterEach, describe, expect, it, vi } from 'vitest';
import { pino } from 'pino';
import { MemoryPubSub, MemoryStore } from '../store/memoryStore.ts';
import { opera, round, snapshot } from '../test/fixtures.ts';
import { Ingestor, featuredOrder } from './ingestor.ts';

const moves = opera().moves;
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(homeThrottleMs = 1000, roundBatchMs = 20) {
  const store = new MemoryStore();
  const pubsub = new MemoryPubSub();
  const bus: { channel: string; message: unknown }[] = [];
  void pubsub.subscribe('live:*', (channel, message) => bus.push({ channel, message }));
  const ingestor = new Ingestor({
    store,
    pubsub,
    logger: pino({ level: 'silent' }),
    homeThrottleMs,
    roundBatchMs,
  });
  return { store, pubsub, bus, ingestor };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Ingestor', () => {
  it('stores state and publishes move events on the game channel', async () => {
    const { store, bus, ingestor } = setup();
    await ingestor.ingest(snapshot({ moves: moves.slice(0, 1) }));
    await ingestor.ingest(snapshot({ moves: moves.slice(0, 3) }));
    await flush();
    expect((await store.getGame('g_1'))?.ply).toBe(3);
    expect(bus.map((b) => b.channel)).toEqual(['live:game:g_1', 'live:game:g_1']);
    expect(bus.map((b) => (b.message as { payload: { ply: number } }).payload.ply)).toEqual([2, 3]);
  });

  it('processes snapshots for one game strictly in order', async () => {
    const { store, bus, ingestor } = setup();
    // Fire without awaiting: order must still hold.
    for (let k = 0; k <= 10; k++) void ingestor.ingest(snapshot({ moves: moves.slice(0, k) }));
    await ingestor.drain();
    await flush();
    expect((await store.getGame('g_1'))?.ply).toBe(10);
    expect(bus.map((b) => (b.message as { payload: { ply: number } }).payload.ply)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it('drops states that fail validation', async () => {
    const { store, ingestor } = setup();
    await ingestor.ingest(snapshot({ id: 'bad id with spaces'.repeat(10) }));
    expect(await store.getGame('bad id with spaces'.repeat(10))).toBeNull();
  });

  it('expires finished games after the TTL', async () => {
    const { store, ingestor } = setup();
    const setGame = vi.spyOn(store, 'setGame');
    await ingestor.ingest(snapshot({ moves, result: '1-0' }));
    expect(setGame).toHaveBeenCalledWith(expect.anything(), { ttlMs: 86_400_000 });
  });

  it('publishes throttled home updates for featured games', async () => {
    vi.useFakeTimers();
    const { store, bus, ingestor } = setup(1000);
    await ingestor.ingest(snapshot({ moves: moves.slice(0, 1) }));
    ingestor.setFeatured('replay:a', { gameId: 'g_1', label: 'Replay' });
    await vi.advanceTimersByTimeAsync(0);
    const homes = () => bus.filter((b) => b.channel === 'live:home');
    expect(homes()).toHaveLength(1); // leading edge

    await ingestor.ingest(snapshot({ moves: moves.slice(0, 2) }));
    await ingestor.ingest(snapshot({ moves: moves.slice(0, 3) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(homes()).toHaveLength(1); // throttled

    await vi.advanceTimersByTimeAsync(1000);
    expect(homes()).toHaveLength(2); // trailing update carries the latest state
    const last = homes().at(-1)!.message as { payload: { featured: { ply: number }[] } };
    expect(last.payload.featured[0]?.ply).toBe(3);
    expect((await store.getFeatured())[0]).toMatchObject({ gameId: 'g_1', label: 'Replay' });
    await ingestor.stop();
  });

  it('batches round board changes into one round:board per window, with board numbers', async () => {
    const { store, bus, ingestor } = setup();
    await ingestor.setRound(
      round([
        { board: 1, gameId: 'g_1' },
        { board: 2, gameId: 'g_2' },
      ]),
    );
    expect((await store.getRound('r_1'))?.boards).toHaveLength(2);

    await ingestor.ingest(snapshot({ id: 'g_1', roundId: 'r_1', moves: moves.slice(0, 1) }));
    await ingestor.ingest(snapshot({ id: 'g_1', roundId: 'r_1', moves: moves.slice(0, 2) }));
    await ingestor.ingest(
      snapshot({ id: 'g_2', sourceId: 'g_2', roundId: 'r_1', moves: moves.slice(0, 1) }),
    );
    await new Promise((r) => setTimeout(r, 60));

    const roundMsgs = bus.filter((b) => b.channel === 'live:round:r_1');
    expect(roundMsgs).toHaveLength(1);
    const payload = roundMsgs[0]!.message as {
      event: string;
      payload: { boards: { gameId: string; board?: number; ply: number }[] };
    };
    expect(payload.event).toBe('round:board');
    expect(payload.payload.boards.map((b) => [b.gameId, b.board, b.ply])).toEqual([
      ['g_1', 1, 2],
      ['g_2', 2, 1],
    ]);
  });

  it('keeps finished rounds for 24 h only', async () => {
    const { store, ingestor } = setup();
    const spy = vi.spyOn(store, 'setRound');
    await ingestor.setRound(round([], { status: 'finished' }));
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ status: 'finished' }), {
      ttlMs: 86_400_000,
    });
  });
});

describe('featuredOrder', () => {
  it('puts broadcasts first, then TV, then the rest, stable within groups', () => {
    const e = (gameId: string) => ({ gameId, label: gameId });
    const slots = new Map([
      ['replay:a', e('r1')],
      ['tv:best', e('t1')],
      ['broadcast:x', e('b1')],
      ['tv:blitz', e('t2')],
      ['broadcast:y', e('b2')],
    ]);
    expect(featuredOrder(slots).map((x) => x.gameId)).toEqual(['b1', 'b2', 't1', 't2', 'r1']);
  });
});
