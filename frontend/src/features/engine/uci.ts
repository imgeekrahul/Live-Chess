import type { Color } from '@chess/shared';

/**
 * Pure UCI helpers (KB 02 "Engine", KB 09 "Engine"). Scores are converted to WHITE's point
 * of view as soon as they are parsed, so the UI never has to think about side to move.
 */

export type Score = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };

export interface EngineInfo {
  depth: number;
  multipv: number;
  /** From the side to move's point of view, as UCI reports it. */
  score: Score;
  pv: string[];
}

/** Parse an `info … score … pv …` line; undefined for lines without a score (e.g. `currmove`). */
export function parseInfo(line: string): EngineInfo | undefined {
  if (!line.startsWith('info ')) return undefined;
  const t = line.split(' ');
  let depth: number | undefined;
  let multipv = 1;
  let score: Score | undefined;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    const tok = t[i];
    if (tok === 'depth') depth = Number(t[++i]);
    else if (tok === 'multipv') multipv = Number(t[++i]);
    else if (tok === 'score') {
      const kind = t[++i];
      const value = Number(t[++i]);
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) score = { kind, value };
      // Skip `lowerbound` / `upperbound` markers: those scores are provisional.
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return undefined;
    } else if (tok === 'pv') {
      pv = t.slice(i + 1);
      break;
    }
  }
  if (depth === undefined || !Number.isFinite(depth) || !score) return undefined;
  return { depth, multipv, score, pv };
}

/** UCI scores are relative to the side to move; flip them for black. */
export function toWhitePov(score: Score, turn: Color): Score {
  return turn === 'white' ? score : { kind: score.kind, value: -score.value };
}

/** `+0.34`, `-1.20`, `#3`, `-#2` (white's point of view). */
export function formatScore(score: Score): string {
  if (score.kind === 'mate') {
    return score.value > 0 ? `#${score.value}` : `-#${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(2)}`;
}

/**
 * White's share of the eval bar, 0–100. Lichess's win-percentage curve, so +1 pawn is a
 * visible but not huge shift. Mates fill the bar. `mate 0` = side to move is mated, which in
 * white POV arrives as value 0, so `whiteMated` disambiguates it.
 */
export function whiteBarPercent(score: Score, whiteMated = false): number {
  if (score.kind === 'mate') {
    if (score.value === 0) return whiteMated ? 0 : 100;
    return score.value > 0 ? 100 : 0;
  }
  const cp = Math.max(-1000, Math.min(1000, score.value));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
