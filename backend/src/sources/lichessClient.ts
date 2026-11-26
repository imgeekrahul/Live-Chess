import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { Logger } from '../config/logger.ts';
import { HttpError, RateLimitedError, streamNdjson } from './ndjson.ts';

/** `GET /api/tv/channels` → { [channel]: { gameId, ... } } (verified against live API 2026-11-26). */
export const TvChannelsSchema = z.record(
  z.string(),
  z.looseObject({ gameId: z.string().min(1).max(32), rating: z.number().optional() }),
);
export type TvChannels = z.infer<typeof TvChannelsSchema>;

export interface LichessClientOptions {
  baseUrl: string;
  userAgent: string;
  token?: string | undefined;
  logger: Logger;
  fetch?: typeof fetch;
  /** Wait after a 429 before any further request (Lichess: a full minute). */
  rateLimitCooldownMs?: number;
}

/**
 * The only place that talks to lichess.org (ADR-1). After any 429, *all* requests
 * from this client wait out the cooldown.
 */
export class LichessClient {
  readonly #o: Required<Omit<LichessClientOptions, 'token'>> & { token?: string | undefined };
  #cooldownUntil = 0;

  constructor(options: LichessClientOptions) {
    this.#o = { fetch: globalThis.fetch, rateLimitCooldownMs: 60_000, ...options };
  }

  async #request(path: string, signal: AbortSignal, accept: string): Promise<Response> {
    const wait = this.#cooldownUntil - Date.now();
    if (wait > 0) await sleep(wait, undefined, { signal });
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

  async getTvChannels(signal: AbortSignal): Promise<TvChannels> {
    const res = await this.#request('/api/tv/channels', signal, 'application/json');
    if (!res.ok) throw new HttpError(res.status);
    return TvChannelsSchema.parse(await res.json());
  }

  /** `GET /api/stream/game/{id}`: info line, every position from the start, final info line. */
  streamGame(id: string, opts: { signal: AbortSignal; stallMs: number }): AsyncGenerator<unknown> {
    return streamNdjson(
      (s) => this.#request(`/api/stream/game/${encodeURIComponent(id)}`, s, 'application/x-ndjson'),
      {
        ...opts,
        onBadLine: (line) =>
          this.#o.logger.warn({ id, line: line.slice(0, 200) }, 'skipping bad NDJSON line'),
      },
    );
  }
}
