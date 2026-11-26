import { Redis } from 'ioredis';
import type { Env } from '../config/env.ts';
import type { Logger } from '../config/logger.ts';
import { MemoryPubSub, MemoryStore } from './memoryStore.ts';
import { RedisPubSub, RedisStore, redisKeys } from './redisStore.ts';
import type { PubSub, Store } from './types.ts';

export type { MessageHandler, PubSub, Store } from './types.ts';

export type StoreBundle =
  | { kind: 'memory'; store: Store; pubsub: PubSub }
  | {
      kind: 'redis';
      store: Store;
      pubsub: PubSub;
      /** Command connection, also used for the worker leader lock. */
      redis: Redis;
      keys: ReturnType<typeof redisKeys>;
    };

/**
 * Redis when REDIS_URL is set (any ROLE), otherwise in-memory (ROLE=all only, D-7).
 * `createRedis` is injectable so tests can pass ioredis-mock.
 */
export function createStoreBundle(
  env: Pick<Env, 'REDIS_URL' | 'REDIS_PREFIX'>,
  logger: Logger,
  createRedis: (url: string) => Redis = (url) => new Redis(url, { lazyConnect: false }),
): StoreBundle {
  const onError = (err: unknown, channel: string) =>
    logger.error({ err, channel }, 'pubsub handler failed');

  if (!env.REDIS_URL) {
    return { kind: 'memory', store: new MemoryStore(), pubsub: new MemoryPubSub(onError) };
  }

  const url = env.REDIS_URL;
  const connect = (role: string) => {
    const client = createRedis(url);
    // ioredis reconnects by itself and emits an error per attempt; log once per outage.
    let down = false;
    client.on('error', (err: Error) => {
      if (down) return;
      down = true;
      logger.warn({ err: err.message, role }, 'redis connection error (retrying)');
    });
    client.on('ready', () => {
      if (down) logger.info({ role }, 'redis reconnected');
      down = false;
    });
    return client;
  };
  const redis = connect('command');
  const prefix = env.REDIS_PREFIX;
  return {
    kind: 'redis',
    redis,
    keys: redisKeys(prefix),
    store: new RedisStore(redis, prefix),
    pubsub: new RedisPubSub(connect('publish'), connect('subscribe'), { prefix, onError }),
  };
}

/** Wait until the store answers, or fail boot with a clear message (D-27 fail fast). */
export async function assertStoreReachable(store: Store, timeoutMs = 10_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`store not reachable within ${timeoutMs} ms`)),
      timeoutMs,
    );
  });
  try {
    if (!(await Promise.race([store.ping(), timeout]))) throw new Error('store ping failed');
  } finally {
    clearTimeout(timer);
  }
}
