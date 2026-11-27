import {
  DOCS,
  isVisible,
  type CatalogEntry,
  type EventRound,
  type MatchSettings,
  type RoundInfo,
  type StandingsResponse,
} from '@chess/shared';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from '../config/logger.ts';
import type {
  BroadcastPlayers,
  BroadcastTop,
  BroadcastTour,
  LichessClient,
} from './lichessClient.ts';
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
  /** Max visible tournaments whose rounds list + standings are kept fresh. */
  maxTours?: number;
  /** Visible rounds beyond `maxRounds` are followed by polling their PGN (no stream slot). */
  maxPolledRounds?: number;
  roundPollMs?: number;
  /** How often a tournament's rounds list + standings are refetched. */
  tourRefreshMs?: number;
}

type SettingsMap = Record<string, MatchSettings>;

/** Every active tournament on /api/broadcast/top as a catalog entry (pure; for tests). */
export function catalogFromTop(top: BroadcastTop, now = new Date()): CatalogEntry[] {
  return top.active.map((a) => ({
    id: broadcastEventId(a.tour.id),
    source: 'lichess-broadcast' as const,
    name: a.tour.name,
    ...(a.tour.tier !== undefined && { tier: a.tour.tier }),
    ...((a.round.url ?? a.tour.url) && { sourceUrl: a.round.url ?? a.tour.url }),
    info: {
      ...(a.tour.info?.format && { format: a.tour.info.format }),
      ...(a.tour.info?.location && { location: a.tour.info.location }),
      ...(a.tour.info?.tc && { timeControl: a.tour.info.tc }),
    },
    round: {
      id: broadcastRoundId(a.round.id),
      name: a.round.name,
      ongoing: a.round.ongoing === true,
      ...(a.round.startsAt !== undefined && { startsAt: a.round.startsAt }),
    },
    updatedAt: now.toISOString(),
  }));
}

/** `/api/broadcast/{tourId}` rounds → our event rounds (pure). */
export function eventRounds(tour: BroadcastTour): EventRound[] {
  return tour.rounds.map((r) => ({
    id: broadcastRoundId(r.id),
    name: r.name,
    status: r.ongoing ? 'live' : r.finished ? 'finished' : 'upcoming',
    ...(r.startsAt !== undefined && { startsAt: r.startsAt }),
  }));
}

/** `/broadcast/{tourId}/players` → standings, ranked (pure). */
export function standingsFrom(players: BroadcastPlayers, now = new Date()): StandingsResponse {
  const rows = players
    .map((p) => ({
      name: p.name,
      ...(p.title && { title: p.title }),
      ...(p.rating !== undefined && { rating: p.rating }),
      ...(p.fideId !== undefined && { fideId: p.fideId }),
      ...(p.fed && { fed: p.fed }),
      played: p.played ?? 0,
      score: p.score ?? 0,
      ...(p.performances?.standard !== undefined && { performance: p.performances.standard }),
      rank: p.rank,
    }))
    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.score - a.score);
  return {
    players: rows.map((r, i) => ({ ...r, rank: r.rank ?? i + 1 })),
    updatedAt: now.toISOString(),
  };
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

/**
 * Ongoing rounds to stream (pure; exported for tests): visible per the admin (D-88), the
 * featured match first, then admin order, then best tier; capped by the stream budget.
 */
export function selectRounds(
  top: BroadcastTop,
  settings: SettingsMap,
  minTier: number,
  max: number,
): TrackedRound[] {
  const entries = new Map(catalogFromTop(top).map((e) => [e.id, e]));
  const rank = (id: string) => {
    const s = settings[id];
    return [s?.featured ? 0 : 1, s?.order ?? 1000] as const;
  };
  return top.active
    .filter((a) => {
      const id = broadcastEventId(a.tour.id);
      return a.round.ongoing === true && isVisible(entries.get(id)!, settings[id], minTier);
    })
    .map((a) => ({
      roundId: a.round.id,
      tourId: a.tour.id,
      tourName: a.tour.name,
      roundName: a.round.name,
      label: `${a.tour.name} · ${a.round.name}`,
      tier: a.tour.tier ?? 0,
      ...(a.round.url && { url: a.round.url }),
    }))
    .sort((a, b) => {
      const [fa, oa] = rank(broadcastEventId(a.tourId));
      const [fb, ob] = rank(broadcastEventId(b.tourId));
      return fa - fb || oa - ob || b.tier - a.tier; // stable within equal keys
    })
    .slice(0, max);
}

export type FollowMode = 'stream' | 'poll';

/** First `streams` rounds get a live stream, the next `polled` are polled (pure; D-91). */
export function assignModes(
  wanted: TrackedRound[],
  streams: number,
  polled: number,
): { round: TrackedRound; mode: FollowMode }[] {
  return wanted.slice(0, streams + polled).map((round, i) => ({
    round,
    mode: i < streams ? 'stream' : 'poll',
  }));
}

interface Follower {
  round: TrackedRound;
  mode: FollowMode;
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
  #settings: SettingsMap = {};
  readonly #tourRefreshedAt = new Map<string, number>();
  /** Aborted to cut the poll sleep short (admin changed settings). */
  #wake = new AbortController();

  constructor(options: LichessBroadcastOptions) {
    this.#o = {
      minTier: 4,
      maxRounds: 2,
      pollMs: 60_000,
      streamStallMs: 5 * 60_000,
      maxTours: 8,
      maxPolledRounds: 8,
      roundPollMs: 30_000,
      tourRefreshMs: 120_000,
      ...options,
    };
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

  /** Poll again now (e.g. an admin switched a match on), instead of waiting for the timer. */
  requestPoll(): void {
    this.#wake.abort();
  }

  async #pollLoop(sink: SourceSink): Promise<void> {
    const signal = this.#ctrl.signal;
    while (!signal.aborted) {
      await this.pollOnce(sink).catch((err: unknown) => {
        if (!signal.aborted) this.#o.logger.warn({ err }, 'failed to poll lichess broadcasts');
      });
      try {
        await sleep(this.#o.pollMs, undefined, {
          signal: AbortSignal.any([signal, this.#wake.signal]),
        });
      } catch {
        if (signal.aborted) return;
      }
      if (this.#wake.signal.aborted) this.#wake = new AbortController();
    }
  }

  /**
   * Publish the catalog, start streams for wanted rounds, stop the rest, and refresh rounds
   * + standings of visible tournaments.
   */
  async pollOnce(sink: SourceSink): Promise<void> {
    const signal = this.#ctrl.signal;
    const top = await this.#o.client.getBroadcastTop(signal);
    const entries = catalogFromTop(top);
    await sink.setDoc(DOCS.catalog('lichess-broadcast'), entries);
    this.#settings = (await sink.getDoc<SettingsMap>(DOCS.settings)) ?? {};

    const all = selectRounds(top, this.#settings, this.#o.minTier, Infinity);
    const plan = assignModes(all, this.#o.maxRounds, this.#o.maxPolledRounds);
    const modes = new Map(plan.map((p) => [p.round.roundId, p.mode]));
    const ids = new Set(modes.keys());
    const ongoing = new Set(top.active.filter((a) => a.round.ongoing).map((a) => a.round.id));
    for (const [id, f] of this.#rounds) {
      if (ids.has(id) && modes.get(id) === f.mode) continue;
      const ended = !ongoing.has(id);
      this.#o.logger.info({ roundId: id, ended, mode: f.mode }, 'stopping round follower');
      f.ctrl.abort();
      this.#rounds.delete(id); // a mode change restarts it below
      if (!ids.has(id)) sink.setFeatured(`broadcast:${id}`, null);
      if (ended) await sink.setRound(roundInfo(f.round, f.boards, 'finished'));
    }
    for (const { round, mode } of plan) {
      if (!this.#rounds.has(round.roundId)) this.#follow(round, mode, sink);
    }

    const tours = new Map(top.active.map((a) => [broadcastEventId(a.tour.id), a.tour.id]));
    const visible = entries
      .filter((e) => isVisible(e, this.#settings[e.id], this.#o.minTier))
      .slice(0, this.#o.maxTours);
    const now = Date.now();
    for (const e of visible) {
      if (now - (this.#tourRefreshedAt.get(e.id) ?? 0) < this.#o.tourRefreshMs) continue;
      this.#tourRefreshedAt.set(e.id, now);
      await this.#refreshTour(e.id, tours.get(e.id)!, sink).catch((err: unknown) => {
        if (!signal.aborted)
          this.#o.logger.warn({ err, matchId: e.id }, 'failed to refresh tournament');
      });
    }
  }

  /** Polling mode: the whole round's PGN every `roundPollMs`; unchanged games are no-ops. */
  async *#pollGames(roundId: string, signal: AbortSignal): AsyncGenerator<string> {
    for (;;) {
      yield* await this.#o.client.getBroadcastRoundPgn(roundId, signal);
      await sleep(this.#o.roundPollMs, undefined, { signal });
    }
  }

  /** Rounds list and standings for one tournament (store docs, 10 min TTL as a safety net). */
  async #refreshTour(matchId: string, tourId: string, sink: SourceSink): Promise<void> {
    const signal = this.#ctrl.signal;
    const ttlMs = 10 * 60_000;
    const tour = await this.#o.client.getBroadcastTour(tourId, signal);
    await sink.setDoc(DOCS.event(matchId), { rounds: eventRounds(tour) }, { ttlMs });
    const players = await this.#o.client.getBroadcastPlayers(tourId, signal);
    await sink.setDoc(DOCS.standings(matchId), standingsFrom(players), { ttlMs });
  }

  #follow(round: TrackedRound, mode: FollowMode, sink: SourceSink): void {
    const ctrl = new AbortController();
    const signal = AbortSignal.any([this.#ctrl.signal, ctrl.signal]);
    const logger = this.#o.logger.child({ roundId: round.roundId });
    const boards = new Map<number, { gameId: string; live: boolean }>();
    const follower: Follower = {
      round,
      mode,
      ctrl,
      boards,
      done: supervise(
        `round:${round.roundId}`,
        (s) => this.#stream(round, boards, sink, s, logger, mode),
        {
          signal,
          logger,
        },
      ).finally(() => {
        if (this.#rounds.get(round.roundId) === follower) this.#rounds.delete(round.roundId);
      }),
    };
    this.#rounds.set(round.roundId, follower);
    logger.info({ label: round.label, mode }, 'following broadcast round');
  }

  async #stream(
    round: TrackedRound,
    boards: Follower['boards'],
    sink: SourceSink,
    signal: AbortSignal,
    logger: Logger,
    mode: FollowMode,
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

    const games =
      mode === 'stream'
        ? this.#o.client.streamBroadcastRound(round.roundId, {
            signal,
            stallMs: this.#o.streamStallMs,
          })
        : this.#pollGames(round.roundId, signal);
    for await (const pgn of games) {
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
      const sorted = [...boards.entries()].sort(([a], [b]) => a - b);
      const chosen = this.#settings[broadcastEventId(round.tourId)]?.featuredBoard;
      const pick =
        (chosen !== undefined ? sorted.find(([n]) => n === chosen) : undefined) ??
        sorted.find(([, b]) => b.live) ??
        sorted[0];
      if (pick && pick[1].gameId !== featured) {
        featured = pick[1].gameId;
        sink.setFeatured(`broadcast:${round.roundId}`, { gameId: featured, label: round.label });
      }
    }
  }
}
