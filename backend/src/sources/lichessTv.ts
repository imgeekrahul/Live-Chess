import { DOCS, type CatalogEntry, type RoundInfo } from '@chess/shared';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from '../config/logger.ts';
import type { LichessClient } from './lichessClient.ts';
import { LichessGameParser, lichessGameId } from './lichessGame.ts';
import { supervise } from './supervisor.ts';
import type { Source, SourceSink } from './types.ts';

export const TV_LABELS: Record<string, string> = {
  best: 'Lichess TV · Top rated',
  bullet: 'Lichess TV · Bullet',
  blitz: 'Lichess TV · Blitz',
  rapid: 'Lichess TV · Rapid',
  classical: 'Lichess TV · Classical',
};

/** Lichess TV as one "match" (KB 16): event `lichess-tv`, one round whose boards are the channels. */
export const TV_MATCH_ID = 'lichess-tv';
export const TV_ROUND_ID = 'lichess-tv-now';

export function tvCatalogEntry(channels: string[], now = new Date()): CatalogEntry {
  return {
    id: TV_MATCH_ID,
    source: 'lichess-tv',
    name: 'Lichess TV',
    sourceUrl: 'https://lichess.org/tv',
    info: {
      format: channels.map((c) => TV_LABELS[c]?.replace('Lichess TV · ', '') ?? c).join(' · '),
    },
    round: { id: TV_ROUND_ID, name: 'Featured games', ongoing: true },
    updatedAt: now.toISOString(),
  };
}

/** Channel order = board order (pure; exported for tests). */
export function tvRound(
  channels: string[],
  slots: Map<string, string>,
  now = new Date(),
): RoundInfo {
  const boards: RoundInfo['boards'] = [];
  channels.forEach((c, i) => {
    const id = slots.get(c);
    if (id && !boards.some((b) => b.gameId === lichessGameId(id))) {
      boards.push({ board: i + 1, gameId: lichessGameId(id) });
    }
  });
  return {
    id: TV_ROUND_ID,
    eventId: TV_MATCH_ID,
    eventName: 'Lichess TV',
    name: 'Featured games',
    status: 'live',
    sourceUrl: 'https://lichess.org/tv',
    boards,
    updatedAt: now.toISOString(),
  };
}

export interface LichessTvOptions {
  client: LichessClient;
  /** Channel keys from /api/tv/channels (D-11: best, blitz, rapid, classical). */
  channels: string[];
  logger: Logger;
  pollMs?: number;
  /** Max game streams kept open (featured + recently featured games still in progress). */
  maxTracked?: number;
  streamStallMs?: number;
  /** Coalesce bursts (the history replay on connect) into one ingest. */
  coalesceMs?: number;
}

interface Tracker {
  lichessId: string;
  ctrl: AbortController;
  done: Promise<void>;
  startedAt: number;
}

/**
 * Lichess TV (KB 03 §2), redesigned after checking the live API (D-37): the TV feeds only
 * carry FENs, so we poll /api/tv/channels to learn each channel's game and follow every
 * featured game with /api/stream/game/{id}, which replays the full move history.
 */
export class LichessTvSource implements Source {
  readonly name = 'lichess-tv';
  readonly #o: Required<LichessTvOptions>;
  readonly #ctrl = new AbortController();
  readonly #slots = new Map<string, string>(); // channel → lichessId
  readonly #trackers = new Map<string, Tracker>();
  #loop: Promise<void> | undefined;

  constructor(options: LichessTvOptions) {
    this.#o = {
      pollMs: 15_000,
      maxTracked: 5, // 4 channels + 1; leaves stream slots for broadcasts (D-77)
      streamStallMs: 3 * 60_000,
      coalesceMs: 100,
      ...options,
    };
  }

  async start(sink: SourceSink): Promise<void> {
    this.#loop = this.#pollLoop(sink);
    this.#o.logger.info({ channels: this.#o.channels }, 'lichess tv source started');
  }

  async stop(): Promise<void> {
    this.#ctrl.abort();
    await this.#loop;
    await Promise.all([...this.#trackers.values()].map((t) => t.done));
  }

  /** For tests/diagnostics. */
  get trackedIds(): string[] {
    return [...this.#trackers.keys()];
  }

  async #pollLoop(sink: SourceSink): Promise<void> {
    const signal = this.#ctrl.signal;
    while (!signal.aborted) {
      await this.pollOnce(sink).catch((err: unknown) => {
        if (!signal.aborted) this.#o.logger.warn({ err }, 'failed to poll lichess tv channels');
      });
      try {
        await sleep(this.#o.pollMs, undefined, { signal });
      } catch {
        return;
      }
    }
  }

  /** One channel poll: update featured slots and start/stop game streams. */
  async pollOnce(sink: SourceSink): Promise<void> {
    const channels = await this.#o.client.getTvChannels(this.#ctrl.signal);
    const before = [...this.#slots.values()].join();
    for (const channel of this.#o.channels) {
      const lichessId = channels[channel]?.gameId;
      if (!lichessId || this.#slots.get(channel) === lichessId) continue;
      this.#slots.set(channel, lichessId);
      this.#track(lichessId, sink);
      sink.setFeatured(`tv:${channel}`, {
        gameId: lichessGameId(lichessId),
        label: TV_LABELS[channel] ?? `Lichess TV · ${channel}`,
      });
    }
    this.#prune();
    await sink.setDoc(DOCS.catalog('lichess-tv'), [tvCatalogEntry(this.#o.channels)]);
    await sink.setDoc(DOCS.event(TV_MATCH_ID), {
      rounds: [{ id: TV_ROUND_ID, name: 'Featured games', status: 'live' }],
    });
    if ([...this.#slots.values()].join() !== before) {
      await sink.setRound(tvRound(this.#o.channels, this.#slots));
    }
  }

  #track(lichessId: string, sink: SourceSink): void {
    if (this.#trackers.has(lichessId)) return;
    const ctrl = new AbortController();
    const signal = AbortSignal.any([this.#ctrl.signal, ctrl.signal]);
    const logger = this.#o.logger.child({ lichessId });
    const tracker: Tracker = {
      lichessId,
      ctrl,
      startedAt: Date.now(),
      done: supervise(`game:${lichessId}`, (s) => this.#follow(lichessId, sink, s, logger), {
        signal,
        logger,
      }).finally(() => {
        if (this.#trackers.get(lichessId) === tracker) this.#trackers.delete(lichessId);
      }),
    };
    this.#trackers.set(lichessId, tracker);
  }

  /** Stop streams for games no longer featured, oldest first, beyond `maxTracked`. */
  #prune(): void {
    const featured = new Set(this.#slots.values());
    const idle = [...this.#trackers.values()]
      .filter((t) => !featured.has(t.lichessId))
      .sort((a, b) => a.startedAt - b.startedAt);
    let excess = this.#trackers.size - this.#o.maxTracked;
    for (const t of idle) {
      if (excess-- <= 0) break;
      t.ctrl.abort();
    }
  }

  async #follow(
    lichessId: string,
    sink: SourceSink,
    signal: AbortSignal,
    logger: Logger,
  ): Promise<'done' | void> {
    const parser = new LichessGameParser(lichessId);
    let timer: NodeJS.Timeout | undefined;
    const flush = async () => {
      clearTimeout(timer);
      timer = undefined;
      const snap = parser.snapshot();
      if (snap) await sink.ingest({ ...snap, eventId: TV_MATCH_ID, roundId: TV_ROUND_ID });
    };
    const schedule = () => {
      timer ??= setTimeout(() => void flush(), this.#o.coalesceMs);
    };

    try {
      const lines = this.#o.client.streamGame(lichessId, {
        signal,
        stallMs: this.#o.streamStallMs,
      });
      for await (const line of lines) {
        parser.push(line);
        if (parser.unsupported) {
          logger.info('skipping non-standard variant');
          return 'done';
        }
        if (parser.finished) {
          await flush();
          logger.info({ ply: parser.ply }, 'game finished');
          return 'done';
        }
        schedule();
      }
      await flush();
    } finally {
      clearTimeout(timer);
    }
  }
}
