import type { GameSummary, RoundResponse } from '@chess/shared';

/**
 * Apply a `round:board` batch to the cached round: replace boards we have by game id,
 * add new ones, keep board order. Returns `stale: true` when a board is unknown and has no
 * board number, so the caller should refetch the round instead.
 */
export function mergeBoards(
  current: RoundResponse,
  updates: readonly GameSummary[],
): { next: RoundResponse; stale: boolean } {
  const byId = new Map(current.games.map((g) => [g.gameId, g]));
  let stale = false;
  for (const u of updates) {
    const prev = byId.get(u.gameId);
    if (!prev && u.board === undefined) stale = true;
    // Keep the board number we know if the update lacks one.
    byId.set(u.gameId, prev && u.board === undefined ? { ...u, board: prev.board } : u);
  }
  const games = [...byId.values()].sort(
    (a, b) => (a.board ?? Number.MAX_SAFE_INTEGER) - (b.board ?? Number.MAX_SAFE_INTEGER),
  );
  return { next: { ...current, games }, stale };
}

/** "3 live · 2 finished" style counts for the round header. */
export function roundCounts(games: readonly GameSummary[]): { live: number; finished: number } {
  let live = 0;
  let finished = 0;
  for (const g of games) {
    if (g.status === 'live') live++;
    else if (g.status === 'finished') finished++;
  }
  return { live, finished };
}
