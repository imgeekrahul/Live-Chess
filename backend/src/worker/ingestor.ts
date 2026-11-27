import { GameStateSchema, type HomeUpdateEvent } from '@chess/shared';
import type { Logger } from '../config/logger.ts';
import { reduceGame, toSummary, type GameSnapshot } from '../domain/gameState.ts';
import type { PubSub, Store } from '../store/index.ts';
import type { FeaturedEntry, SourceSink } from '../sources/types.ts';

export const channels = {
  game: (id: string) => `live:game:${id}`,
  home: 'live:home',
} as const;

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

  constructor(options: IngestorOptions) {
    this.#o = {
      now: () => new Date(),
      homeThrottleMs: 1000,
      finishedTtlMs: 24 * 60 * 60 * 1000,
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

  /** Wait for queued snapshots; used on shutdown and in tests. */
  async drain(): Promise<void> {
    await Promise.all(this.#queues.values());
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#homeTimer);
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
  }

  #isFeatured(gameId: string): boolean {
    for (const e of this.#featured.values()) if (e.gameId === gameId) return true;
    return false;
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
        if (state) featured.push(toSummary(state, label));
      }
      await store.setFeatured(featured);
      const msg: HomeBusMessage = { event: 'home:update', payload: { featured } };
      await pubsub.publish(channels.home, msg);
    } catch (err) {
      logger.error({ err }, 'failed to publish home update');
    }
  }
}
