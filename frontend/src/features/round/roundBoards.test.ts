import type { GameSummary, RoundResponse } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import { mergeBoards, roundCounts } from './roundBoards.ts';

const g = (
  gameId: string,
  board: number | undefined,
  ply = 0,
  status: GameSummary['status'] = 'live',
): GameSummary => ({
  gameId,
  white: { id: 'w', name: 'W' },
  black: { id: 'b', name: 'B' },
  fen: 'x',
  clocks: { updatedAt: '2026-11-27T12:00:00.000Z' },
  status,
  result: '*',
  ply,
  ...(board !== undefined && { board }),
});
const round = (games: GameSummary[]): RoundResponse => ({
  round: {
    id: 'r',
    eventId: 'e',
    eventName: 'E',
    name: 'R',
    status: 'live',
    updatedAt: '2026-11-27T12:00:00.000Z',
  },
  games,
});

describe('mergeBoards', () => {
  it('replaces changed boards and keeps board order', () => {
    const { next, stale } = mergeBoards(round([g('a', 1), g('b', 2)]), [g('b', 2, 5)]);
    expect(stale).toBe(false);
    expect(next.games.map((x) => [x.gameId, x.ply])).toEqual([
      ['a', 0],
      ['b', 5],
    ]);
  });

  it('inserts a new numbered board in place, and flags unknown unnumbered boards as stale', () => {
    const added = mergeBoards(round([g('a', 1), g('c', 3)]), [g('b', 2)]);
    expect(added.next.games.map((x) => x.gameId)).toEqual(['a', 'b', 'c']);
    expect(mergeBoards(round([g('a', 1)]), [g('z', undefined)]).stale).toBe(true);
  });

  it('keeps a known board number when an update lacks it', () => {
    const { next } = mergeBoards(round([g('a', 4)]), [g('a', undefined, 9)]);
    expect(next.games[0]).toMatchObject({ board: 4, ply: 9 });
  });
});

describe('roundCounts', () => {
  it('counts live and finished boards', () => {
    expect(roundCounts([g('a', 1), g('b', 2, 0, 'finished'), g('c', 3)])).toEqual({
      live: 2,
      finished: 1,
    });
  });
});
