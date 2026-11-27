import type { GameState, GameSummary, RoundInfo } from '@chess/shared';
import type { Redis } from 'ioredis';
import type { MessageHandler, PubSub, Store } from './types.ts';

/** Redis keys (KB 08 "Redis keys"). An optional prefix lets several apps/tests share one Redis. */
export const redisKeys = (prefix = '') => ({
  game: (id: string) => `${prefix}game:${id}:state`,
  round: (id: string) => `${prefix}round:${id}`,
  doc: (name: string) => `${prefix}doc:${name}`,
  featured: `${prefix}featured`,
  leader: `${prefix}worker:leader`,
});

/**
 * Store backed by Redis strings holding JSON. `setGame` without a TTL also clears any
 * earlier TTL (plain SET does), so a game that was finished and then reset lives on.
 */
export class RedisStore implements Store {
  readonly #redis: Redis;
  readonly #keys: ReturnType<typeof redisKeys>;

  constructor(redis: Redis, prefix = '') {
    this.#redis = redis;
    this.#keys = redisKeys(prefix);
  }

  async getGame(id: string): Promise<GameState | null> {
    const raw = await this.#redis.get(this.#keys.game(id));
    return raw ? (JSON.parse(raw) as GameState) : null;
  }

  async setGame(state: GameState, options: { ttlMs?: number } = {}): Promise<void> {
    const key = this.#keys.game(state.id);
    const json = JSON.stringify(state);
    if (options.ttlMs !== undefined) await this.#redis.set(key, json, 'PX', options.ttlMs);
    else await this.#redis.set(key, json);
  }

  async deleteGame(id: string): Promise<void> {
    await this.#redis.del(this.#keys.game(id));
  }

  async getGames(ids: readonly string[]): Promise<(GameState | null)[]> {
    if (ids.length === 0) return [];
    const raws = await this.#redis.mget(ids.map((id) => this.#keys.game(id)));
    return raws.map((raw) => (raw ? (JSON.parse(raw) as GameState) : null));
  }

  async getRound(id: string): Promise<RoundInfo | null> {
    const raw = await this.#redis.get(this.#keys.round(id));
    return raw ? (JSON.parse(raw) as RoundInfo) : null;
  }

  async setRound(round: RoundInfo, options: { ttlMs?: number } = {}): Promise<void> {
    const key = this.#keys.round(round.id);
    const json = JSON.stringify(round);
    if (options.ttlMs !== undefined) await this.#redis.set(key, json, 'PX', options.ttlMs);
    else await this.#redis.set(key, json);
  }

  async getDoc<T>(name: string): Promise<T | null> {
    const raw = await this.#redis.get(this.#keys.doc(name));
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async setDoc(name: string, value: unknown, options: { ttlMs?: number } = {}): Promise<void> {
    const key = this.#keys.doc(name);
    const json = JSON.stringify(value);
    if (options.ttlMs !== undefined) await this.#redis.set(key, json, 'PX', options.ttlMs);
    else await this.#redis.set(key, json);
  }

  async getFeatured(): Promise<GameSummary[]> {
    const raw = await this.#redis.get(this.#keys.featured);
    return raw ? (JSON.parse(raw) as GameSummary[]) : [];
  }

  async setFeatured(list: GameSummary[]): Promise<void> {
    await this.#redis.set(this.#keys.featured, JSON.stringify(list));
  }

  async ping(): Promise<boolean> {
    return (await this.#redis.ping()) === 'PONG';
  }

  async close(): Promise<void> {
    await this.#redis.quit();
  }
}

/** Our patterns are exact names or `prefix*`; escape Redis glob characters in the fixed part. */
export function toRedisPattern(pattern: string): { glob: boolean; redis: string } {
  if (!pattern.endsWith('*')) return { glob: false, redis: pattern };
  return { glob: true, redis: `${pattern.slice(0, -1).replace(/[*?[\]\\]/g, '\\$&')}*` };
}

/**
 * Pub/sub over Redis. Redis needs a dedicated connection for subscribing, so this takes two
 * clients. Messages are JSON. One Redis subscription per pattern, shared by its handlers;
 * ioredis re-subscribes automatically after a reconnect.
 */
export class RedisPubSub implements PubSub {
  readonly #pub: Redis;
  readonly #sub: Redis;
  readonly #prefix: string;
  readonly #handlers = new Map<string, Set<MessageHandler>>();
  readonly #onError: (error: unknown, channel: string) => void;

  constructor(
    pub: Redis,
    sub: Redis,
    options: { prefix?: string; onError?: (error: unknown, channel: string) => void } = {},
  ) {
    this.#pub = pub;
    this.#sub = sub;
    this.#prefix = options.prefix ?? '';
    this.#onError = options.onError ?? (() => {});
    sub.on('message', (channel: string, raw: string) => this.#dispatch(channel, channel, raw));
    sub.on('pmessage', (pattern: string, channel: string, raw: string) =>
      this.#dispatch(pattern, channel, raw),
    );
  }

  async publish(channel: string, message: unknown): Promise<void> {
    await this.#pub.publish(this.#prefix + channel, JSON.stringify(message));
  }

  async subscribe(pattern: string, handler: MessageHandler): Promise<() => Promise<void>> {
    const { glob, redis } = toRedisPattern(this.#prefix + pattern);
    let set = this.#handlers.get(redis);
    if (!set) {
      set = new Set();
      this.#handlers.set(redis, set);
      if (glob) await this.#sub.psubscribe(redis);
      else await this.#sub.subscribe(redis);
    }
    set.add(handler);
    return async () => {
      const current = this.#handlers.get(redis);
      if (!current?.delete(handler) || current.size > 0) return;
      this.#handlers.delete(redis);
      if (glob) await this.#sub.punsubscribe(redis);
      else await this.#sub.unsubscribe(redis);
    };
  }

  async close(): Promise<void> {
    this.#handlers.clear();
    await Promise.all([this.#sub.quit(), this.#pub.quit()]);
  }

  #dispatch(redisPattern: string, fullChannel: string, raw: string): void {
    const handlers = this.#handlers.get(redisPattern);
    if (!handlers) return;
    const channel = fullChannel.slice(this.#prefix.length);
    let message: unknown;
    try {
      message = JSON.parse(raw);
    } catch (error) {
      this.#onError(error, channel);
      return;
    }
    for (const handler of handlers) {
      try {
        handler(channel, message);
      } catch (error) {
        this.#onError(error, channel);
      }
    }
  }
}
