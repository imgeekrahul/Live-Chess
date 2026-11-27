import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { Logger } from '../config/logger.ts';
import { HttpError, RateLimitedError, streamNdjson, streamText } from './ndjson.ts';
import { PgnGameSplitter } from './pgnStream.ts';

/** `GET /api/tv/channels` → { [channel]: { gameId, ... } } (verified against live API 2026-11-26). */
export const TvChannelsSchema = z.record(
  z.string(),
  z.looseObject({ gameId: z.string().min(1).max(32), rating: z.number().optional() }),
);
export type TvChannels = z.infer<typeof TvChannelsSchema>;

/** `GET /api/broadcast/top` (verified 2026-11-27). Only the fields we use are validated. */
export const BroadcastTopSchema = z.looseObject({
  active: z.array(
    z.looseObject({
      tour: z.looseObject({
        id: z.string().min(1).max(32),
        name: z.string().min(1).max(200),
        slug: z.string().max(200).optional(),
        tier: z.number().int().optional(),
        url: z.url().optional(),
        info: z
          .looseObject({
            format: z.string().max(200).optional(),
            location: z.string().max(200).optional(),
            tc: z.string().max(300).optional(),
          })
          .optional(),
      }),
      round: z.looseObject({
        id: z.string().min(1).max(32),
        name: z.string().min(1).max(200),
        ongoing: z.boolean().optional(),
        startsAt: z.number().optional(),
        url: z.url().optional(),
      }),
    }),
  ),
});
export type BroadcastTop = z.infer<typeof BroadcastTopSchema>;

/** `GET /api/broadcast/-/-/{roundId}`: per-game live info. Clocks in centiseconds, thinkTime in s. */
export const BroadcastRoundSchema = z.looseObject({
  games: z.array(
    z.looseObject({
      id: z.string().min(1).max(32),
      thinkTime: z.number().nonnegative().optional(),
      players: z.array(z.looseObject({ fed: z.string().max(8).optional() })).optional(),
    }),
  ),
});
export type BroadcastRound = z.infer<typeof BroadcastRoundSchema>;

/** `GET /api/broadcast/{tourId}` (verified 2026-11-27): tour info + every round. */
export const BroadcastTourSchema = z.looseObject({
  tour: z.looseObject({ id: z.string(), name: z.string() }),
  rounds: z.array(
    z.looseObject({
      id: z.string().min(1).max(32),
      name: z.string().min(1).max(200),
      ongoing: z.boolean().optional(),
      finished: z.boolean().optional(),
      startsAt: z.number().optional(),
    }),
  ),
});
export type BroadcastTour = z.infer<typeof BroadcastTourSchema>;

/** `GET /broadcast/{tourId}/players` (not under /api; verified 2026-11-27): standings. */
export const BroadcastPlayersSchema = z.array(
  z.looseObject({
    name: z.string().min(1).max(200),
    title: z.string().max(10).optional(),
    rating: z.number().int().optional(),
    fideId: z.number().int().optional(),
    fed: z.string().max(8).optional(),
    played: z.number().int().nonnegative().optional(),
    score: z.number().optional(),
    rank: z.number().int().positive().optional(),
    performances: z.record(z.string(), z.number()).optional(),
  }),
);
export type BroadcastPlayers = z.infer<typeof BroadcastPlayersSchema>;

export interface LichessClientOptions {
  baseUrl: string;
  userAgent: string;
  token?: string | undefined;
  logger: Logger;
  fetch?: typeof fetch;
  /** Wait after a 429 before any further request (Lichess: a full minute). */
  rateLimitCooldownMs?: number;
  /**
   * Minimum gap between the *start* of two requests. Lichess rate-limits bursts (verified
   * 2026-11-27: ~11 requests in one second at boot → 429), so starts are queued (D-76).
   */
  minIntervalMs?: number;
  /**
   * Max streams open at once across all sources. Lichess allows ~10 concurrent streams per
   * IP (verified 2026-11-27: the 11th got 429), so stay below with room for reconnects (D-77).
   */
  maxStreams?: number;
}

/**
 * The only place that talks to lichess.org (ADR-1). After any 429, *all* requests
 * from this client wait out the cooldown.
 */
export class LichessClient {
  readonly #o: Required<Omit<LichessClientOptions, 'token'>> & { token?: string | undefined };
  #cooldownUntil = 0;
  #nextSlot = 0;
  #openStreams = 0;
  /** Each returns false if its waiter was aborted, so the wake-up passes to the next one. */
  readonly #streamWaiters: (() => boolean)[] = [];

  constructor(options: LichessClientOptions) {
    this.#o = {
      fetch: globalThis.fetch,
      rateLimitCooldownMs: 60_000,
      minIntervalMs: 500,
      maxStreams: 8,
      ...options,
    };
  }

  async #request(path: string, signal: AbortSignal, accept: string): Promise<Response> {
    // Reserve the next start slot (after any 429 cooldown), then wait for it.
    const now = Date.now();
    const at = Math.max(now, this.#cooldownUntil, this.#nextSlot);
    this.#nextSlot = at + this.#o.minIntervalMs;
    if (at > now) await sleep(at - now, undefined, { signal });
    const headers: Record<string, string> = { 'user-agent': this.#o.userAgent, accept };
    if (this.#o.token) headers.authorization = `Bearer ${this.#o.token}`;
    const res = await this.#o.fetch(new URL(path, this.#o.baseUrl), { headers, signal });
    if (res.status === 429) {
      this.#cooldownUntil = Date.now() + this.#o.rateLimitCooldownMs;
      this.#o.logger.warn({ path }, 'lichess rate limit hit; pausing all requests');
      await res.body?.cancel();
      throw new RateLimitedError();
    }
    return res;
  }

  /** Number of streams currently open (diagnostics/tests). */
  get openStreams(): number {
    return this.#openStreams;
  }

  get maxStreams(): number {
    return this.#o.maxStreams;
  }

  /** Holds a stream slot for the lifetime of `gen`; waits (abortably) while all are taken. */
  async *#limited<T>(signal: AbortSignal, gen: () => AsyncGenerator<T>): AsyncGenerator<T> {
    while (this.#openStreams >= this.#o.maxStreams) {
      signal.throwIfAborted();
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          settled = true;
          reject(signal.reason as Error);
        };
        signal.addEventListener('abort', onAbort, { once: true });
        this.#streamWaiters.push(() => {
          if (settled) return false;
          settled = true;
          signal.removeEventListener('abort', onAbort);
          resolve();
          return true;
        });
      });
    }
    this.#openStreams++;
    try {
      yield* gen();
    } finally {
      this.#openStreams--;
      for (let wake = this.#streamWaiters.shift(); wake; wake = this.#streamWaiters.shift()) {
        if (wake()) break;
      }
    }
  }

  async getTvChannels(signal: AbortSignal): Promise<TvChannels> {
    const res = await this.#request('/api/tv/channels', signal, 'application/json');
    if (!res.ok) throw new HttpError(res.status);
    return TvChannelsSchema.parse(await res.json());
  }

  async getBroadcastTop(signal: AbortSignal): Promise<BroadcastTop> {
    const res = await this.#request('/api/broadcast/top?page=1', signal, 'application/json');
    if (!res.ok) throw new HttpError(res.status);
    return BroadcastTopSchema.parse(await res.json());
  }

  async getBroadcastTour(tourId: string, signal: AbortSignal): Promise<BroadcastTour> {
    const res = await this.#request(
      `/api/broadcast/${encodeURIComponent(tourId)}`,
      signal,
      'application/json',
    );
    if (!res.ok) throw new HttpError(res.status);
    return BroadcastTourSchema.parse(await res.json());
  }

  async getBroadcastPlayers(tourId: string, signal: AbortSignal): Promise<BroadcastPlayers> {
    const path = `/broadcast/${encodeURIComponent(tourId)}/players`;
    const res = await this.#request(path, signal, 'application/json');
    if (!res.ok) throw new HttpError(res.status);
    return BroadcastPlayersSchema.parse(await res.json());
  }

  async getBroadcastRound(roundId: string, signal: AbortSignal): Promise<BroadcastRound> {
    const path = `/api/broadcast/-/-/${encodeURIComponent(roundId)}`;
    const res = await this.#request(path, signal, 'application/json');
    if (!res.ok) throw new HttpError(res.status);
    return BroadcastRoundSchema.parse(await res.json());
  }

  /** `GET /api/broadcast/round/{id}.pgn`: every game of a round, once (polling mode, D-91). */
  async getBroadcastRoundPgn(roundId: string, signal: AbortSignal): Promise<string[]> {
    const path = `/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`;
    const res = await this.#request(path, signal, 'application/x-chess-pgn');
    if (!res.ok) throw new HttpError(res.status);
    const splitter = new PgnGameSplitter();
    return [...splitter.push(await res.text()), ...splitter.flush()];
  }

  /**
   * `GET /api/stream/broadcast/round/{id}.pgn`: every game's full PGN on connect, then the full
   * PGN of a game again each time it changes. Yields one complete PGN game at a time.
   */
  streamBroadcastRound(
    roundId: string,
    opts: { signal: AbortSignal; stallMs: number },
  ): AsyncGenerator<string> {
    const path = `/api/stream/broadcast/round/${encodeURIComponent(roundId)}.pgn`;
    const request = (s: AbortSignal) => this.#request(path, s, 'application/x-chess-pgn');
    return this.#limited(opts.signal, async function* () {
      const splitter = new PgnGameSplitter();
      for await (const text of streamText(request, opts)) yield* splitter.push(text);
      yield* splitter.flush();
    });
  }

  /** `GET /api/stream/game/{id}`: info line, every position from the start, final info line. */
  streamGame(id: string, opts: { signal: AbortSignal; stallMs: number }): AsyncGenerator<unknown> {
    return this.#limited(opts.signal, () =>
      streamNdjson(
        (s) =>
          this.#request(`/api/stream/game/${encodeURIComponent(id)}`, s, 'application/x-ndjson'),
        {
          ...opts,
          onBadLine: (line) =>
            this.#o.logger.warn({ id, line: line.slice(0, 200) }, 'skipping bad NDJSON line'),
        },
      ),
    );
  }
}
