import {
  GameStateSchema,
  type HomeUpdateEvent,
  type RoundBoardEvent,
  type RoundInfo,
} from '@chess/shared';
import type { Logger } from '../config/logger.ts';
import { reduceGame, toSummary, type GameSnapshot } from '../domain/gameState.ts';
import type { PubSub, Store } from '../store/index.ts';
import type { FeaturedEntry, SourceSink } from '../sources/types.ts';

export const channels = {
  game: (id: string) => `live:game:${id}`,
  home: 'live:home',
  round: (id: string) => `live:round:${id}`,
} as const;

/** Message on `live:round:{id}`. */
export interface RoundBusMessage {
  event: 'round:board';
  payload: RoundBoardEvent;
}

/** Message on `live:home`. */
export interface HomeBusMessage {
  event: 'home:update';
  payload: HomeUpdateEvent;
}

export interface IngestorOptions {
  store: Store;
  pubsub: PubSub;
  logger: Logger;
  now?: () => Date;
  /** Max one home:update per this window (KB 10: batch grid updates). */
  homeThrottleMs?: number;
  /** Keep finished games this long (KB 08: 24 h). */
  finishedTtlMs?: number;
  /** Batch window for `round:board` (KB 10: grids get batched updates). */
  roundBatchMs?: number;
}

/**
 * Turns source snapshots into stored state + published live events (KB 06 pipeline).
 * Snapshots for the same game are processed strictly in order.
 */
/** Home order: tournament boards first, then Lichess TV, then anything else (replay). */
const SLOT_PRIORITY = ['broadcast:', 'tv:'];
export function featuredOrder(slots: Map<string, FeaturedEntry>): FeaturedEntry[] {
  const rank = (slot: string) => {
    const i = SLOT_PRIORITY.findIndex((p) => slot.startsWith(p));
    return i < 0 ? SLOT_PRIORITY.length : i;
  };
  // Array.prototype.sort is stable, so slots keep insertion order within a group.
  return [...slots.entries()].sort(([a], [b]) => rank(a) - rank(b)).map(([, e]) => e);
}

export class Ingestor implements SourceSink {
  readonly #o: Required<IngestorOptions>;
  readonly #queues = new Map<string, Promise<void>>();
  readonly #featured = new Map<string, FeaturedEntry>(); // slot → entry
  #homeTimer: NodeJS.Timeout | undefined;
  #homeDirty = false;
  #stopped = false;
  /** roundId → (gameId → board), from setRound; used to label summaries with board numbers. */
  readonly #roundBoards = new Map<string, Map<string, number>>();
  /** roundId → games changed since the last round:board flush. */
  readonly #roundDirty = new Map<string, Set<string>>();
  readonly #roundTimers = new Map<string, NodeJS.Timeout>();

  constructor(options: IngestorOptions) {
    this.#o = {
      now: () => new Date(),
      homeThrottleMs: 1000,
      finishedTtlMs: 24 * 60 * 60 * 1000,
      roundBatchMs: 500,
      ...options,
    };
  }

  ingest(snapshot: GameSnapshot): Promise<void> {
    const prev = this.#queues.get(snapshot.id) ?? Promise.resolve();
    const next = prev
      .then(() => this.#process(snapshot))
      .catch((err: unknown) =>
        this.#o.logger.error({ err, gameId: snapshot.id }, 'failed to ingest snapshot'),
      );
    this.#queues.set(snapshot.id, next);
    void next.finally(() => {
      if (this.#queues.get(snapshot.id) === next) this.#queues.delete(snapshot.id);
    });
    return next;
  }

  setFeatured(slot: string, entry: FeaturedEntry | null): void {
    if (entry) this.#featured.set(slot, entry);
    else this.#featured.delete(slot);
    this.#scheduleHome();
  }

  getDoc<T>(name: string): Promise<T | null> {
    return this.#o.store.getDoc<T>(name);
  }

  setDoc(name: string, value: unknown, options?: { ttlMs?: number }): Promise<void> {
    return this.#o.store.setDoc(name, value, options);
  }

  async setRound(round: RoundInfo): Promise<void> {
    this.#roundBoards.set(round.id, new Map(round.boards.map((b) => [b.gameId, b.board])));
    await this.#o.store.setRound(
      round,
      round.status === 'finished' ? { ttlMs: this.#o.finishedTtlMs } : undefined,
    );
  }

  /** Wait for queued snapshots; used on shutdown and in tests. */
  async drain(): Promise<void> {
    await Promise.all(this.#queues.values());
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#homeTimer);
    for (const t of this.#roundTimers.values()) clearTimeout(t);
    this.#roundTimers.clear();
    await this.drain();
  }

  async #process(snapshot: GameSnapshot): Promise<void> {
    const { store, pubsub, logger } = this.#o;
    const prev = await store.getGame(snapshot.id);
    const { state, events } = reduceGame(prev, snapshot, this.#o.now().toISOString());

    const valid = GameStateSchema.safeParse(state);
    if (!valid.success) {
      logger.warn({ gameId: snapshot.id, issues: valid.error.issues }, 'dropping invalid state');
      return;
    }
    if (prev && events.length === 0 && prev.updatedAt === state.updatedAt) return; // no change

    await store.setGame(
      state,
      state.status === 'finished' ? { ttlMs: this.#o.finishedTtlMs } : undefined,
    );
    for (const e of events) await pubsub.publish(channels.game(state.id), e);
    if (this.#isFeatured(state.id)) this.#scheduleHome();
    if (state.roundId) this.#scheduleRound(state.roundId, state.id);
  }

  /** Trailing batch per round: one `round:board` with every board that changed in the window. */
  #scheduleRound(roundId: string, gameId: string): void {
    if (this.#stopped) return;
    let dirty = this.#roundDirty.get(roundId);
    if (!dirty) this.#roundDirty.set(roundId, (dirty = new Set()));
    dirty.add(gameId);
    if (this.#roundTimers.has(roundId)) return;
    this.#roundTimers.set(
      roundId,
      setTimeout(() => {
        this.#roundTimers.delete(roundId);
        void this.#flushRound(roundId);
      }, this.#o.roundBatchMs),
    );
  }

  async #flushRound(roundId: string): Promise<void> {
    const ids = [...(this.#roundDirty.get(roundId) ?? [])];
    this.#roundDirty.delete(roundId);
    if (ids.length === 0) return;
    const { store, pubsub, logger } = this.#o;
    try {
      const boards = this.#roundBoards.get(roundId);
      const states = await store.getGames(ids);
      const summaries = states
        .filter((s) => s !== null)
        .map((s) => toSummary(s, undefined, boards?.get(s.id)));
      const msg: RoundBusMessage = {
        event: 'round:board',
        payload: { roundId, boards: summaries },
      };
      await pubsub.publish(channels.round(roundId), msg);
    } catch (err) {
      logger.error({ err, roundId }, 'failed to publish round update');
    }
  }

  #isFeatured(gameId: string): boolean {
    for (const e of this.#featured.values()) if (e.gameId === gameId) return true;
    return false;
  }

  #boardOf(state: { id: string; roundId?: string | undefined }): number | undefined {
    return state.roundId ? this.#roundBoards.get(state.roundId)?.get(state.id) : undefined;
  }

  /** Leading-edge throttle with a trailing update so the last change is never lost. */
  #scheduleHome(): void {
    if (this.#stopped) return;
    if (this.#homeTimer) {
      this.#homeDirty = true;
      return;
    }
    void this.#publishHome();
    this.#homeTimer = setTimeout(() => {
      this.#homeTimer = undefined;
      if (this.#homeDirty) {
        this.#homeDirty = false;
        this.#scheduleHome();
      }
    }, this.#o.homeThrottleMs);
  }

  async #publishHome(): Promise<void> {
    const { store, pubsub, logger } = this.#o;
    try {
      const featured = [];
      const seen = new Set<string>();
      for (const { gameId, label } of featuredOrder(this.#featured)) {
        if (seen.has(gameId)) continue; // same game in two slots: keep the first
        seen.add(gameId);
        const state = await store.getGame(gameId);
        if (state) featured.push(toSummary(state, label, this.#boardOf(state)));
      }
      await store.setFeatured(featured);
      const msg: HomeBusMessage = { event: 'home:update', payload: { featured } };
      await pubsub.publish(channels.home, msg);
    } catch (err) {
      logger.error({ err }, 'failed to publish home update');
    }
  }
}
