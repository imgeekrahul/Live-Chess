import type { ClientToServerEvents, ServerToClientEvents } from '@chess/shared';
import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer, type App } from './api/http/server.ts';
import { createStoreBundle, type StoreBundle } from './store/index.ts';
import { startWorker, type Worker } from './worker/index.ts';

/**
 * The production split (KB 10): ROLE=worker and ROLE=api as separate "processes" that share
 * nothing but Redis (ioredis-mock's shared in-memory server stands in for a real one).
 */
const logger = pino({ level: 'silent' });
const redisEnv = { REDIS_URL: 'redis://test:6379', REDIS_PREFIX: 'it:' };
const mock = () => new RedisMock() as unknown as Redis;
const workerEnv = {
  REPLAY_ENABLED: true,
  REPLAY_INTERVAL_MS: 100,
  LICHESS_TV_ENABLED: false,
  LICHESS_BROADCAST_ENABLED: false,
  LICHESS_BROADCAST_MIN_TIER: 4,
  LICHESS_BROADCAST_MAX_ROUNDS: 3,
  LICHESS_TV_CHANNELS: [],
  LICHESS_BASE_URL: 'https://lichess.org',
};

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  await mock().flushall();
});

async function worker(): Promise<{ bundle: StoreBundle; worker: Worker }> {
  const bundle = createStoreBundle(redisEnv, logger, mock);
  const w = await startWorker(bundle, workerEnv, logger);
  cleanups.push(async () => {
    await w.stop();
    await bundle.pubsub.close();
    await bundle.store.close();
  });
  return { bundle, worker: w };
}

describe('API and worker split over Redis', () => {
  it('worker ingests, API serves REST and pushes live updates', async () => {
    await worker();

    const bundle = createStoreBundle(redisEnv, logger, mock);
    const app: App = await buildServer({
      env: { NODE_ENV: 'test', WEB_ORIGIN: ['http://localhost:5173'] },
      logger,
      store: bundle.store,
      pubsub: bundle.pubsub,
    });
    await app.listen({ host: '127.0.0.1', port: 0 });
    const client: Socket<ServerToClientEvents, ClientToServerEvents> = connect(
      `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/live`,
      { transports: ['websocket'] },
    );
    cleanups.push(async () => {
      client.close();
      await app.close();
      await bundle.pubsub.close();
      await bundle.store.close();
    });

    expect((await app.inject('/ready')).statusCode).toBe(200);
    await new Promise<void>((r) => client.on('connect', r));
    const update = new Promise<number>((r) =>
      client.on('home:update', (e) => r(e.featured.length)),
    );
    await client.emitWithAck('home:subscribe', {});
    expect(await update).toBe(2); // two replay fixtures

    const live = (await app.inject('/api/live')).json<{ featured: { gameId: string }[] }>();
    const gameId = live.featured[0]!.gameId;
    const ack = await client.emitWithAck('game:subscribe', { gameId });
    expect(ack.ok).toBe(true);
    const move = await new Promise<number>((r) => client.on('game:move', (e) => r(e.ply)));
    expect(move).toBeGreaterThan(ack.ok ? ack.ply : 0);
  });

  it('only one of two workers leads; a graceful stop releases the lock', async () => {
    const first = await worker();
    await worker();
    const leader = await mock().get('it:worker:leader');
    expect(leader).toBeTruthy();

    // Takeover timing is covered in leader.test.ts; here: shutdown frees the lock at once.
    await first.worker.stop();
    expect(await mock().get('it:worker:leader')).toBeNull();
  });
});
