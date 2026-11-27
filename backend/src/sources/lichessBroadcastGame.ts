import type { PlayerRef } from '@chess/shared';
import type { GameSnapshot } from '../domain/gameState.ts';
import { parsePgn } from '../domain/pgn.ts';

/**
 * One game ("chapter") of a Lichess broadcast round → GameSnapshot (KB 03 §1, verified
 * against the live API 2026-11-27). Pure, so it is tested with recorded PGN.
 */

export const broadcastGameId = (chapterId: string) => `bcast-${chapterId}`;
export const broadcastRoundId = (roundId: string) => `bcast-r-${roundId}`;
export const broadcastEventId = (tourId: string) => `bcast-t-${tourId}`;

/** Chapter id = last path segment of `GameURL` (or `Site`). */
export function chapterIdOf(headers: Record<string, string>): string | undefined {
  for (const url of [headers.GameURL, headers.Site]) {
    const m = url?.match(/\/([A-Za-z0-9]{8})\/?$/);
    if (m) return m[1];
  }
  return undefined;
}

/** `Round "2.4"` → board 4. */
export function boardOf(headers: Record<string, string>): number | undefined {
  const m = headers.Round?.match(/\.(\d+)$/);
  return m ? Number(m[1]) : undefined;
}

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .slice(0, 50) || 'unknown';

export function playerFromHeaders(
  headers: Record<string, string>,
  side: 'White' | 'Black',
  federation?: string,
): PlayerRef {
  const name = headers[side]?.trim() || '?';
  const fideId = Number(headers[`${side}FideId`]);
  const rating = Number(headers[`${side}Elo`]);
  const title = headers[`${side}Title`]?.trim();
  return {
    id: Number.isInteger(fideId) && fideId > 0 ? `fide-${fideId}` : `name-${slug(name)}`,
    name: name.slice(0, 200),
    ...(title && title.length <= 10 && { title }),
    ...(Number.isInteger(rating) && rating > 0 && { rating }),
    ...(Number.isInteger(fideId) && fideId > 0 && { fideId }),
    ...(federation && { federation }),
  };
}

export interface BroadcastContext {
  tourId: string;
  roundId: string;
  /** From the round JSON, keyed by chapter id. */
  extras?: Map<string, { thinkTimeSec?: number; feds?: [string?, string?] }>;
  nowMs?: number;
}

export type BroadcastGame =
  | { ok: true; chapterId: string; board?: number; snapshot: GameSnapshot; error?: string }
  | { ok: false; reason: string };

export function broadcastSnapshot(pgn: string, ctx: BroadcastContext): BroadcastGame {
  const parsed = parsePgn(pgn);
  const { headers } = parsed;
  const chapterId = chapterIdOf(headers);
  if (!chapterId) return { ok: false, reason: 'no GameURL/Site chapter id' };
  const variant = headers.Variant;
  if (
    variant &&
    variant.toLowerCase() !== 'standard' &&
    variant.toLowerCase() !== 'from position'
  ) {
    return { ok: false, reason: `unsupported variant ${variant}` };
  }

  const extra = ctx.extras?.get(chapterId);
  const live = parsed.result === '*';
  const clocksAt =
    live && extra?.thinkTimeSec !== undefined
      ? new Date((ctx.nowMs ?? Date.now()) - extra.thinkTimeSec * 1000).toISOString()
      : undefined;

  return {
    ok: true,
    chapterId,
    board: boardOf(headers),
    ...(parsed.error && {
      error: `ply ${parsed.error.ply} ${parsed.error.san}: ${parsed.error.message}`,
    }),
    snapshot: {
      id: broadcastGameId(chapterId),
      source: 'lichess-broadcast',
      sourceId: chapterId,
      eventId: broadcastEventId(ctx.tourId),
      roundId: broadcastRoundId(ctx.roundId),
      white: playerFromHeaders(headers, 'White', extra?.feds?.[0]),
      black: playerFromHeaders(headers, 'Black', extra?.feds?.[1]),
      initialFen: parsed.initialFen,
      moves: parsed.moves,
      result: parsed.result,
      ...(parsed.termination && { termination: parsed.termination }),
      ...(clocksAt && { clocksAt }),
    },
  };
}
