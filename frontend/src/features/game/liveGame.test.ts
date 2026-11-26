import { START_FEN, type GameMoveEvent, type GameState } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import {
  applyEnd,
  applyMove,
  clocksAt,
  describeResult,
  fenAt,
  moveRows,
  nextViewPly,
  shouldLoad,
} from './liveGame.ts';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const AFTER_NF3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';

const t = (s: number) => new Date(Date.UTC(2026, 10, 27, 12, 0, s)).toISOString();

function game(overrides: Partial<GameState> = {}): GameState {
  return {
    id: 'g1',
    source: 'replay',
    sourceId: 'g1',
    white: { id: 'w', name: 'White' },
    black: { id: 'b', name: 'Black' },
    initialFen: START_FEN,
    moves: [
      { ply: 1, san: 'e4', uci: 'e2e4', fen: AFTER_E4, clockMs: 599_000 },
      { ply: 2, san: 'e5', uci: 'e7e5', fen: AFTER_E5, clockMs: 598_000 },
    ],
    fen: AFTER_E5,
    turn: 'white',
    clocks: { whiteMs: 599_000, blackMs: 598_000, updatedAt: t(2) },
    status: 'live',
    result: '*',
    ply: 2,
    updatedAt: t(2),
    ...overrides,
  };
}

const nf3: GameMoveEvent = {
  gameId: 'g1',
  ply: 3,
  san: 'Nf3',
  uci: 'g1f3',
  fen: AFTER_NF3,
  clocks: { whiteMs: 597_000, blackMs: 598_000, updatedAt: t(5) },
  at: t(5),
};

describe('applyMove', () => {
  it('appends the next ply with the mover clock', () => {
    const r = applyMove(game(), nf3);
    expect(r.outcome).toBe('applied');
    expect(r.game).toMatchObject({ ply: 3, fen: AFTER_NF3, turn: 'black', updatedAt: t(5) });
    expect(r.game.moves[2]).toMatchObject({ ply: 3, san: 'Nf3', clockMs: 597_000 });
  });

  it('ignores plies we already have and reports gaps', () => {
    expect(applyMove(game(), { ...nf3, ply: 2 }).outcome).toBe('duplicate');
    const gap = applyMove(game(), { ...nf3, ply: 5 });
    expect(gap.outcome).toBe('gap');
    expect(gap.game.ply).toBe(2);
  });
});

describe('follow-live and loading', () => {
  it('advances the view only when it was on the latest ply', () => {
    expect(nextViewPly(2, 2, 3)).toBe(3);
    expect(nextViewPly(1, 2, 3)).toBe(1);
    expect(nextViewPly(5, 6, 2)).toBe(2); // history shrank under us (reset)
  });

  it('does not load an older snapshot of the same game', () => {
    const current = game({ updatedAt: t(5) });
    expect(shouldLoad(null, current)).toBe(true);
    expect(shouldLoad(current, game({ updatedAt: t(2) }))).toBe(false);
    expect(shouldLoad(current, game({ updatedAt: t(6) }))).toBe(true);
    expect(shouldLoad(current, game({ id: 'other', updatedAt: t(1) }))).toBe(true);
  });
});

describe('position and clocks at a ply', () => {
  it('returns the FEN after each ply', () => {
    expect(fenAt(game(), 0)).toBe(START_FEN);
    expect(fenAt(game(), 1)).toBe(AFTER_E4);
  });

  it('uses live clocks at the latest ply and frozen move clocks in history', () => {
    expect(clocksAt(game(), 2)).toMatchObject({ frozen: false, clocks: { whiteMs: 599_000 } });
    expect(clocksAt(game(), 1)).toMatchObject({
      frozen: true,
      clocks: { whiteMs: 599_000, blackMs: 598_000 },
    });
    // Before any move each side shows its earliest known time.
    expect(clocksAt(game(), 0).clocks).toMatchObject({ whiteMs: 599_000, blackMs: 598_000 });
  });
});

describe('moveRows', () => {
  it('pairs moves by number', () => {
    expect(moveRows(game()).map((r) => [r.number, r.white?.san, r.black?.san])).toEqual([
      [1, 'e4', 'e5'],
    ]);
  });

  it('starts with an empty white cell when black moves first', () => {
    const rows = moveRows({
      initialFen: AFTER_E4.replace(' 0 1', ' 0 7'),
      moves: [{ ply: 1, san: 'e5', uci: 'e7e5', fen: AFTER_E5 }],
    });
    expect(rows).toEqual([{ number: 7, black: expect.objectContaining({ san: 'e5' }) }]);
  });
});

describe('results', () => {
  it('describes how the game ended', () => {
    expect(describeResult(game())).toBeUndefined();
    const ended = applyEnd(game(), { gameId: 'g1', result: '1-0', termination: 'resignation' });
    expect(ended.status).toBe('finished');
    expect(describeResult(ended)).toBe('White wins by resignation');
    expect(
      describeResult(game({ status: 'finished', result: '1/2-1/2', termination: 'stalemate' })),
    ).toBe('Draw by stalemate');
    expect(describeResult(game({ status: 'finished', result: '0-1' }))).toBe('Black wins');
  });
});
