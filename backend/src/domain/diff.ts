import type { MoveRecord } from '@chess/shared';

export type MoveDiff =
  | { kind: 'none' }
  /** New plies at the end; `added` are the new moves in order. */
  | { kind: 'append'; added: MoveRecord[] }
  /** Earlier moves changed or the list shrank (board correction). */
  | { kind: 'reset'; firstChangedPly: number };

/** Compare move lists by UCI (KB 06 ingestion pipeline). */
export function diffMoves(prev: readonly MoveRecord[], next: readonly MoveRecord[]): MoveDiff {
  let common = 0;
  const max = Math.min(prev.length, next.length);
  while (common < max && prev[common]!.uci === next[common]!.uci) common++;

  if (common === prev.length) {
    return next.length === prev.length
      ? { kind: 'none' }
      : { kind: 'append', added: next.slice(common) };
  }
  return { kind: 'reset', firstChangedPly: common + 1 };
}
