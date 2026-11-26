import { START_FEN } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import { turnFromFen, uciSquares } from './chess.ts';

describe('turnFromFen', () => {
  it('reads the side to move', () => {
    expect(turnFromFen(START_FEN)).toBe('white');
    expect(turnFromFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe('black');
  });
});

describe('uciSquares', () => {
  it('splits a move into from/to squares', () => {
    expect(uciSquares('e2e4')).toEqual(['e2', 'e4']);
    expect(uciSquares('e7e8q')).toEqual(['e7', 'e8']);
  });
  it('ignores missing or malformed moves', () => {
    expect(uciSquares(undefined)).toBeUndefined();
    expect(uciSquares('')).toBeUndefined();
    expect(uciSquares('z9e4')).toBeUndefined();
  });
});
