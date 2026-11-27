import type { GameState, GameSummary, RoundInfo } from '@chess/shared';

/**
 * Hot live state (KB 08 "Redis keys"). Implemented in memory when REDIS_URL
 * is unset (decision D-7), and by Redis otherwise.
 */
export interface Store {
  getGame(id: string): Promise<GameState | null>;
  setGame(state: GameState, options?: { ttlMs?: number }): Promise<void>;
  deleteGame(id: string): Promise<void>;
  /** Several games at once, in the same order (null for missing). One MGET in Redis. */
  getGames(ids: readonly string[]): Promise<(GameState | null)[]>;
  getRound(id: string): Promise<RoundInfo | null>;
  setRound(round: RoundInfo, options?: { ttlMs?: number }): Promise<void>;
  /** Small named JSON documents (catalog, match settings, standings…; key `doc:{name}`). */
  getDoc<T>(name: string): Promise<T | null>;
  setDoc(name: string, value: unknown, options?: { ttlMs?: number }): Promise<void>;
  /** Current featured games for the home page (Redis key `featured`). */
  getFeatured(): Promise<GameSummary[]>;
  setFeatured(list: GameSummary[]): Promise<void>;
  /** Readiness probe. */
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export type MessageHandler = (channel: string, message: unknown) => void;

/**
 * Worker → API fan-out (KB 08 "Pub/sub channels").
 * Patterns support an exact channel name or a trailing `*` (e.g. `live:*`).
 */
export interface PubSub {
  publish(channel: string, message: unknown): Promise<void>;
  /** Resolves to an unsubscribe function. */
  subscribe(pattern: string, handler: MessageHandler): Promise<() => Promise<void>>;
  close(): Promise<void>;
}
