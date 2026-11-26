import type { GameState, GameSummary } from '@chess/shared';
import { matchesPattern } from './pattern.ts';
import type { MessageHandler, PubSub, Store } from './types.ts';

interface Entry {
  state: GameState;
  expiresAt?: number;
}

/**
 * In-memory Store. Values are deep-cloned on the way in and out so callers get
 * the same no-shared-references semantics they would get from Redis JSON.
 */
export class MemoryStore implements Store {
  readonly #games = new Map<string, Entry>();
  #featured: GameSummary[] = [];
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  async getGame(id: string): Promise<GameState | null> {
    const entry = this.#games.get(id);
    if (!entry) return null;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.#now()) {
      this.#games.delete(id);
      return null;
    }
    return structuredClone(entry.state);
  }

  async setGame(state: GameState, options: { ttlMs?: number } = {}): Promise<void> {
    const entry: Entry = { state: structuredClone(state) };
    if (options.ttlMs !== undefined) entry.expiresAt = this.#now() + options.ttlMs;
    this.#games.set(state.id, entry);
  }

  async deleteGame(id: string): Promise<void> {
    this.#games.delete(id);
  }

  async getFeatured(): Promise<GameSummary[]> {
    return structuredClone(this.#featured);
  }

  async setFeatured(list: GameSummary[]): Promise<void> {
    this.#featured = structuredClone(list);
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.#games.clear();
    this.#featured = [];
  }
}

interface Subscription {
  pattern: string;
  handler: MessageHandler;
}

/**
 * In-memory PubSub. Delivery is asynchronous (microtask), like Redis, so
 * publishers never run subscriber code synchronously. Handler errors are
 * reported via `onError` and never break other subscribers.
 */
export class MemoryPubSub implements PubSub {
  readonly #subs = new Set<Subscription>();
  readonly #onError: (error: unknown, channel: string) => void;

  constructor(onError: (error: unknown, channel: string) => void = () => {}) {
    this.#onError = onError;
  }

  async publish(channel: string, message: unknown): Promise<void> {
    for (const sub of this.#subs) {
      if (!matchesPattern(sub.pattern, channel)) continue;
      const copy = structuredClone(message);
      queueMicrotask(() => {
        try {
          sub.handler(channel, copy);
        } catch (error) {
          this.#onError(error, channel);
        }
      });
    }
  }

  async subscribe(pattern: string, handler: MessageHandler): Promise<() => Promise<void>> {
    const sub: Subscription = { pattern, handler };
    this.#subs.add(sub);
    return async () => {
      this.#subs.delete(sub);
    };
  }

  async close(): Promise<void> {
    this.#subs.clear();
  }
}
