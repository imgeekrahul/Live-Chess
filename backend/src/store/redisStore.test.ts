import { START_FEN, type GameState, type GameSummary } from '@chess/shared';
import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertStoreReachable, createStoreBundle } from './index.ts';
import { RedisPubSub, RedisStore, toRedisPattern } from './redisStore.ts';

// ioredis-mock instances share one in-memory server, like separate processes on one Redis.
const client = () => new RedisMock() as unknown as Redis;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const at = '2026-11-27T12:00:00.000Z';
const game = (id = 'g_1'): GameState => ({
  id,
  source: 'replay',
  sourceId: id,
  white: { id: 'w', name: 'W' },
  black: { id: 'b', name: 'B' },
  initialFen: START_FEN,
  moves: [],
  fen: START_FEN,
  turn: 'white',
  clocks: { updatedAt: at },
  status: 'live',
  result: '*',
  ply: 0,
  updatedAt: at,
});

beforeEach(async () => {
  await client().flushall();
});

describe('RedisStore', () => {
  it('round-trips games under the KB 08 key', async () => {
    const redis = client();
    const store = new RedisStore(redis, 'lb:');
    await store.setGame(game());
    expect(await store.getGame('g_1')).toEqual(game());
    expect(await redis.exists('lb:game:g_1:state')).toBe(1);
    expect(await store.getGame('nope')).toBeNull();
    await store.deleteGame('g_1');
    expect(await store.getGame('g_1')).toBeNull();
  });

  it('sets a TTL only when asked, and a later plain set clears it', async () => {
    const redis = client();
    const store = new RedisStore(redis);
    await store.setGame(game(), { ttlMs: 60_000 });
    expect(await redis.pttl('game:g_1:state')).toBeGreaterThan(59_000);
    await store.setGame(game());
    expect(await redis.pttl('game:g_1:state')).toBe(-1);
  });

  it('stores the featured list and answers ping', async () => {
    const store = new RedisStore(client());
    expect(await store.getFeatured()).toEqual([]);
    const list = [{ gameId: 'g_1' } as GameSummary];
    await store.setFeatured(list);
    expect(await store.getFeatured()).toEqual(list);
    expect(await store.ping()).toBe(true);
    await expect(assertStoreReachable(store, 500)).resolves.toBeUndefined();
  });
});

describe('RedisStore rounds and batch reads', () => {
  it('uses MGET for several games and stores rounds under round:{id}', async () => {
    const redis = client();
    const store = new RedisStore(redis, 'lb:');
    await store.setGame(game('a'));
    await store.setGame(game('b'));
    expect((await store.getGames(['b', 'x', 'a'])).map((g) => g?.id ?? null)).toEqual([
      'b',
      null,
      'a',
    ]);
    expect(await store.getGames([])).toEqual([]);
    const r = {
      id: 'r',
      eventId: 'e',
      eventName: 'E',
      name: 'R1',
      status: 'live' as const,
      boards: [],
      updatedAt: at,
    };
    await store.setRound(r, { ttlMs: 60_000 });
    expect(await store.getRound('r')).toEqual(r);
    expect(await redis.pttl('lb:round:r')).toBeGreaterThan(59_000);
    expect(await store.getRound('nope')).toBeNull();
  });
});

describe('RedisPubSub', () => {
  let buses: RedisPubSub[] = [];
  const bus = (prefix = '', onError?: (e: unknown) => void) => {
    const b = new RedisPubSub(client(), client(), { prefix, onError });
    buses.push(b);
    return b;
  };
  afterEach(async () => {
    await Promise.all(buses.map((b) => b.close()));
    buses = [];
  });

  it('delivers between separate connections (worker → API) by pattern and exact name', async () => {
    const worker = bus('lb:');
    const api = bus('lb:');
    const all = vi.fn();
    const one = vi.fn();
    await api.subscribe('live:*', all);
    await api.subscribe('live:game:g_2', one);
    await worker.publish('live:game:g_1', { event: 'game:move', payload: { ply: 1 } });
    await sleep(20);
    expect(all).toHaveBeenCalledWith('live:game:g_1', { event: 'game:move', payload: { ply: 1 } });
    expect(one).not.toHaveBeenCalled();
  });

  it('isolates prefixes and stops after the last handler unsubscribes', async () => {
    const a = bus('a:');
    const other = bus('b:');
    const h1 = vi.fn();
    const h2 = vi.fn();
    const off1 = await a.subscribe('live:*', h1);
    const off2 = await a.subscribe('live:*', h2);
    await other.publish('live:home', 1);
    await off1();
    await a.publish('live:home', 2);
    await sleep(20);
    expect(h1).not.toHaveBeenCalled();
    expect(h2).toHaveBeenCalledTimes(1);
    await off2();
    await a.publish('live:home', 3);
    await sleep(20);
    expect(h2).toHaveBeenCalledTimes(1);
  });

  it('reports bad JSON and throwing handlers without stopping others', async () => {
    const onError = vi.fn();
    const ps = bus('', onError);
    const good = vi.fn();
    await ps.subscribe('x', () => {
      throw new Error('boom');
    });
    await ps.subscribe('x', good);
    await client().publish('x', 'not json');
    await ps.publish('x', 1);
    await sleep(20);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(good).toHaveBeenCalledWith('x', 1);
  });

  it('escapes glob characters in the fixed part of a pattern', () => {
    expect(toRedisPattern('live:*')).toEqual({ glob: true, redis: 'live:*' });
    expect(toRedisPattern('a?b[*')).toEqual({ glob: true, redis: 'a\\?b\\[*' });
    expect(toRedisPattern('live:home')).toEqual({ glob: false, redis: 'live:home' });
  });
});

describe('createStoreBundle', () => {
  it('uses memory without REDIS_URL and Redis with it', async () => {
    const logger = pino({ level: 'silent' });
    expect(createStoreBundle({ REDIS_URL: undefined, REDIS_PREFIX: '' }, logger).kind).toBe(
      'memory',
    );
    const bundle = createStoreBundle(
      { REDIS_URL: 'redis://x:6379', REDIS_PREFIX: 'lb:' },
      logger,
      client,
    );
    expect(bundle.kind).toBe('redis');
    if (bundle.kind !== 'redis') return;
    expect(bundle.keys.leader).toBe('lb:worker:leader');
    expect(await bundle.store.ping()).toBe(true);
    await bundle.pubsub.close();
    await bundle.store.close();
  });
});
