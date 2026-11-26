import type { Env } from '../config/env.ts';
import type { Logger } from '../config/logger.ts';
import { MemoryPubSub, MemoryStore } from './memoryStore.ts';
import type { PubSub, Store } from './types.ts';

export type { MessageHandler, PubSub, Store } from './types.ts';

export interface StoreBundle {
  kind: 'memory' | 'redis';
  store: Store;
  pubsub: PubSub;
}

export function createStoreBundle(env: Pick<Env, 'REDIS_URL'>, logger: Logger): StoreBundle {
  if (env.REDIS_URL) {
    // Redis implementation is planned for Phase 1 (KB 13). Fail loudly rather than silently
    // falling back to memory, which would break a multi-process deployment.
    throw new Error(
      'REDIS_URL is set, but the Redis store is not implemented yet. Leave REDIS_URL empty to use the in-memory store.',
    );
  }
  return {
    kind: 'memory',
    store: new MemoryStore(),
    pubsub: new MemoryPubSub((err, channel) =>
      logger.error({ err, channel }, 'pubsub handler failed'),
    ),
  };
}
