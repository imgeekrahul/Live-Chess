import type { RoundInfo } from '@chess/shared';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from '../config/logger.ts';
import type { BroadcastTop, LichessClient } from './lichessClient.ts';
import {
  broadcastEventId,
  broadcastGameId,
  broadcastRoundId,
  broadcastSnapshot,
  type BroadcastContext,
} from './lichessBroadcastGame.ts';
import { supervise } from './supervisor.ts';
import type { Source, SourceSink } from './types.ts';

export interface LichessBroadcastOptions {
  client: LichessClient;
  logger: Logger;
  /** Only follow tournaments at least this important (Lichess tier: 3 normal … 5 best). */
  minTier?: number;
  /** Max rounds streamed at once (one HTTP stream each). */
  maxRounds?: number;
  pollMs?: number;
  /** OTB games can go many minutes without a move; a stalled stream just reconnects. */
  streamStallMs?: number;
}

export interface TrackedRound {
  roundId: string;
  tourId: string;
  tourName: string;
  roundName: string;
  label: string;
  tier: number;
  url?: string;
}

/** Ongoing rounds worth following, best tier first (pure; exported for tests). */
export function selectRounds(top: BroadcastTop, minTier: number, max: number): TrackedRound[] {
  return top.active
    .filter((a) => a.round.ongoing === true && (a.tour.tier ?? 0) >= minTier)
    .map((a) => ({
      roundId: a.round.id,
      tourId: a.tour.id,
      tourName: a.tour.name,
      roundName: a.round.name,
      label: `${a.tour.name} · ${a.round.name}`,
      tier: a.tour.tier ?? 0,
      ...(a.round.url && { url: a.round.url }),
    }))
    .sort((a, b) => b.tier - a.tier) // stable: keeps Lichess's order within a tier
    .slice(0, max);
}

interface Follower {
  round: TrackedRound;
  ctrl: AbortController;
  done: Promise<void>;
  /** board → { gameId, live }; survives reconnects so the round page keeps its boards. */
  boards: Map<number, { gameId: string; live: boolean }>;
}

/** Round info for the store from what we have seen so far (pure; exported for tests). */
export function roundInfo(
  round: TrackedRound,
  boards: Map<number, { gameId: string }>,
  status: RoundInfo['status'],
  now = new Date(),
): RoundInfo {
  return {
    id: broadcastRoundId(round.roundId),
    eventId: broadcastEventId(round.tourId),
    eventName: round.tourName,
    name: round.roundName,
    status,
    ...(round.url && { sourceUrl: round.url }),
    boards: [...boards.entries()]
      .sort(([a], [b]) => a - b)
      .map(([board, { gameId }]) => ({ board, gameId })),
    updatedAt: now.toISOString(),
  };
}

/**
 * Lichess Broadcasts (KB 03 §1). Polls `/api/broadcast/top` for ongoing rounds and streams
 * each one's PGN. The stream starts with every game's full PGN, so no separate snapshot is
 * needed; each later chunk is one game's full, updated PGN, diffed by the reducer as usual.
 * Each round's lowest live board is featured on the home page.
 */
export class LichessBroadcastSource implements Source {
  readonly name = 'lichess-broadcast';
  readonly #o: Required<LichessBroadcastOptions>;
  readonly #ctrl = new AbortController();
  readonly #rounds = new Map<string, Follower>();
  #loop: Promise<void> | undefined;

  constructor(options: LichessBroadcastOptions) {
    this.#o = { minTier: 4, maxRounds: 2, pollMs: 60_000, streamStallMs: 5 * 60_000, ...options };
  }

  async start(sink: SourceSink): Promise<void> {
    this.#loop = this.#pollLoop(sink);
    this.#o.logger.info(
      { minTier: this.#o.minTier, maxRounds: this.#o.maxRounds },
      'lichess broadcast source started',
    );
  }

  async stop(): Promise<void> {
    this.#ctrl.abort();
    await this.#loop;
    await Promise.all([...this.#rounds.values()].map((f) => f.done));
  }

  get roundIds(): string[] {
    return [...this.#rounds.keys()];
  }

  async #pollLoop(sink: SourceSink): Promise<void> {
    const signal = this.#ctrl.signal;
    while (!signal.aborted) {
      await this.pollOnce(sink).catch((err: unknown) => {
        if (!signal.aborted) this.#o.logger.warn({ err }, 'failed to poll lichess broadcasts');
      });
      try {
        await sleep(this.#o.pollMs, undefined, { signal });
      } catch {
        return;
      }
    }
  }

  /** Start streams for newly ongoing rounds; stop rounds that ended or dropped out. */
  async pollOnce(sink: SourceSink): Promise<void> {
    const top = await this.#o.client.getBroadcastTop(this.#ctrl.signal);
    const wanted = selectRounds(top, this.#o.minTier, this.#o.maxRounds);
    const ids = new Set(wanted.map((r) => r.roundId));
    for (const [id, f] of this.#rounds) {
      if (!ids.has(id)) {
        this.#o.logger.info({ roundId: id }, 'round no longer ongoing; stopping stream');
        f.ctrl.abort();
        sink.setFeatured(`broadcast:${id}`, null);
        await sink.setRound(roundInfo(f.round, f.boards, 'finished'));
      }
    }
    for (const round of wanted) if (!this.#rounds.has(round.roundId)) this.#follow(round, sink);
  }

  #follow(round: TrackedRound, sink: SourceSink): void {
    const ctrl = new AbortController();
    const signal = AbortSignal.any([this.#ctrl.signal, ctrl.signal]);
    const logger = this.#o.logger.child({ roundId: round.roundId });
    const boards = new Map<number, { gameId: string; live: boolean }>();
    const follower: Follower = {
      round,
      ctrl,
      boards,
      done: supervise(
        `round:${round.roundId}`,
        (s) => this.#stream(round, boards, sink, s, logger),
        {
          signal,
          logger,
        },
      ).finally(() => {
        if (this.#rounds.get(round.roundId) === follower) this.#rounds.delete(round.roundId);
      }),
    };
    this.#rounds.set(round.roundId, follower);
    logger.info({ label: round.label }, 'following broadcast round');
  }

  async #stream(
    round: TrackedRound,
    boards: Follower['boards'],
    sink: SourceSink,
    signal: AbortSignal,
    logger: Logger,
  ): Promise<void> {
    const ctx: BroadcastContext = {
      tourId: round.tourId,
      roundId: round.roundId,
      extras: new Map(),
    };
    // Think times let clocks of games joined mid-think start at the right value (D-75).
    try {
      const info = await this.#o.client.getBroadcastRound(round.roundId, signal);
      for (const g of info.games) {
        ctx.extras!.set(g.id, {
          ...(g.thinkTime !== undefined && { thinkTimeSec: g.thinkTime }),
          feds: [g.players?.[0]?.fed, g.players?.[1]?.fed],
        });
      }
    } catch (err) {
      if (signal.aborted) throw err;
      logger.warn({ err }, 'round info unavailable; clocks start from now');
    }

    let featured: string | undefined;
    let order = 0;

    for await (const pgn of this.#o.client.streamBroadcastRound(round.roundId, {
      signal,
      stallMs: this.#o.streamStallMs,
    })) {
      const game = broadcastSnapshot(pgn, { ...ctx, nowMs: Date.now() });
      if (!game.ok) {
        logger.debug({ reason: game.reason }, 'skipping broadcast game');
        continue;
      }
      if (game.error)
        logger.warn(
          { chapterId: game.chapterId, error: game.error },
          'bad move in broadcast PGN; using legal prefix',
        );
      // Think time only applies to the position at connect time; federations always do.
      const extra = ctx.extras!.get(game.chapterId);
      if (extra) delete extra.thinkTimeSec;
      await sink.ingest(game.snapshot);

      const gameId = broadcastGameId(game.chapterId);
      const known = [...boards.entries()].find(([, b]) => b.gameId === gameId)?.[0];
      const board = known ?? game.board ?? 1000 + order++;
      boards.set(board, { gameId, live: game.snapshot.result === '*' });
      if (known === undefined) await sink.setRound(roundInfo(round, boards, 'live'));
      const pick =
        [...boards.entries()].sort(([a], [b]) => a - b).find(([, b]) => b.live) ??
        [...boards.entries()].sort(([a], [b]) => a - b)[0];
      if (pick && pick[1].gameId !== featured) {
        featured = pick[1].gameId;
        sink.setFeatured(`broadcast:${round.roundId}`, { gameId: featured, label: round.label });
      }
    }
  }
}
