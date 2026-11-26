import { describe, expect, it } from 'vitest';
import { opera } from '../test/fixtures.ts';
import { diffMoves } from './diff.ts';

const moves = opera().moves;

describe('diffMoves', () => {
  it('none when identical', () => {
    expect(diffMoves(moves.slice(0, 5), moves.slice(0, 5))).toEqual({ kind: 'none' });
    expect(diffMoves([], [])).toEqual({ kind: 'none' });
  });

  it('append with the new plies', () => {
    const d = diffMoves(moves.slice(0, 5), moves.slice(0, 7));
    expect(d).toEqual({ kind: 'append', added: moves.slice(5, 7) });
    expect(diffMoves([], moves.slice(0, 1))).toMatchObject({ kind: 'append' });
  });

  it('reset when the list shrinks (move retracted)', () => {
    expect(diffMoves(moves.slice(0, 7), moves.slice(0, 6))).toEqual({
      kind: 'reset',
      firstChangedPly: 7,
    });
  });

  it('reset at the first changed ply (board correction)', () => {
    const corrected = [...moves.slice(0, 3), { ...moves[3]!, uci: 'f8e7' }, ...moves.slice(4, 6)];
    expect(diffMoves(moves.slice(0, 6), corrected)).toEqual({
      kind: 'reset',
      firstChangedPly: 4,
    });
  });
});
