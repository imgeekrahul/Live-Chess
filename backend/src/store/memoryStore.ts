import type { GameState, GameSummary, RoundInfo } from '@chess/shared';
import { matchesPattern } from './pattern.ts';
import type { MessageHandler, PubSub, Store } from './types.ts';

interface Entry<T> {
  value: T;
  expiresAt?: number;
}

/**
 * In-memory Store. Values are deep-cloned on the way in and out so callers get
 * the same no-shared-references semantics they would get from Redis JSON.
 */
export class MemoryStore implements Store {
  readonly #games = new Map<string, Entry<GameState>>();
  readonly #rounds = new Map<string, Entry<RoundInfo>>();
  readonly #docs = new Map<string, Entry<unknown>>();
  #featured: GameSummary[] = [];
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  #get<T>(map: Map<string, Entry<T>>, id: string): T | null {
    const entry = map.get(id);
    if (!entry) return null;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.#now()) {
      map.delete(id);
      return null;
    }
    return structuredClone(entry.value);
  }

  #set<T>(map: Map<string, Entry<T>>, id: string, value: T, ttlMs?: number): void {
    const entry: Entry<T> = { value: structuredClone(value) };
    if (ttlMs !== undefined) entry.expiresAt = this.#now() + ttlMs;
    map.set(id, entry);
  }

  async getGame(id: string): Promise<GameState | null> {
    return this.#get(this.#games, id);
  }

  async getGames(ids: readonly string[]): Promise<(GameState | null)[]> {
    return ids.map((id) => this.#get(this.#games, id));
  }

  async setGame(state: GameState, options: { ttlMs?: number } = {}): Promise<void> {
    this.#set(this.#games, state.id, state, options.ttlMs);
  }

  async deleteGame(id: string): Promise<void> {
    this.#games.delete(id);
  }

  async getRound(id: string): Promise<RoundInfo | null> {
    return this.#get(this.#rounds, id);
  }

  async setRound(round: RoundInfo, options: { ttlMs?: number } = {}): Promise<void> {
    this.#set(this.#rounds, round.id, round, options.ttlMs);
  }

  async getDoc<T>(name: string): Promise<T | null> {
    return this.#get(this.#docs, name) as T | null;
  }

  async setDoc(name: string, value: unknown, options: { ttlMs?: number } = {}): Promise<void> {
    this.#set(this.#docs, name, value, options.ttlMs);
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
    this.#rounds.clear();
    this.#docs.clear();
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
