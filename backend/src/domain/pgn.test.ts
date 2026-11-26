import { describe, expect, it } from 'vitest';
import { START_FEN } from '@chess/shared';
import { fixture } from '../test/fixtures.ts';
import { parseClock, parseMovetext, parsePgn, splitPgn } from './pgn.ts';

describe('parsePgn', () => {
  it('parses a full game with headers, SAN, UCI and FENs', () => {
    const g = parsePgn(fixture('opera-game'));
    expect(g.error).toBeUndefined();
    expect(g.headers.White).toBe('Paul Morphy');
    expect(g.result).toBe('1-0');
    expect(g.termination).toBe('checkmate');
    expect(g.initialFen).toBe(START_FEN);
    expect(g.moves).toHaveLength(33);
    expect(g.moves[0]).toEqual({
      ply: 1,
      san: 'e4',
      uci: 'e2e4',
      // chess.js only writes an en-passant square when a capture is actually possible
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    });
    expect(g.moves[22]).toMatchObject({ ply: 23, san: 'O-O-O', uci: 'e1c1' });
    expect(g.moves.at(-1)).toMatchObject({ san: 'Rd8#', uci: 'd1d8' });
  });

  it('extracts [%clk] clocks per move', () => {
    const g = parsePgn(
      '[Result "*"]\n\n1. e4 { [%clk 1:59:58] } e5 { [%eval 0.2] [%clk 1:59:51.5] } 2. Nf3 *',
    );
    expect(g.moves.map((m) => m.clockMs)).toEqual([7_198_000, 7_191_500, undefined]);
    expect(g.result).toBe('*');
  });

  it('keeps the legal prefix and reports an illegal move', () => {
    const g = parsePgn('1. e4 e5 2. Ke3 Nc6 *');
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(g.error).toMatchObject({ ply: 3, san: 'Ke3' });
  });

  it('supports games from a custom FEN', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1';
    const g = parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1... Kd7 2. e4 *`);
    expect(g.initialFen).toBe(fen);
    expect(g.moves.map((m) => m.uci)).toEqual(['e8d7', 'e2e4']);
  });

  it('handles a game with no moves yet', () => {
    const g = parsePgn('[White "A"]\n[Black "B"]\n[Result "*"]\n\n*');
    expect(g.moves).toEqual([]);
    expect(g.result).toBe('*');
    expect(g.error).toBeUndefined();
  });

  it('reports an invalid FEN instead of throwing', () => {
    expect(parsePgn('[FEN "garbage"]\n\n1. e4 *').error?.message).toMatch(/FEN/);
  });

  it('prefers the Result header and falls back to the movetext result', () => {
    expect(parsePgn('[Result "1/2-1/2"]\n\n1. e4 *').result).toBe('1/2-1/2');
    expect(parsePgn('1. e4 0-1').result).toBe('0-1');
  });
});

describe('parseMovetext', () => {
  it('skips variations, NAGs, annotations and line comments', () => {
    const { tokens, result } = parseMovetext(
      '1. e4!! $1 e5?! (1... c5 2. Nf3 {sicilian (comment)} d6) 2. Nf3 ; rest of line\n Nc6 1-0',
    );
    expect(tokens.map((t) => t.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(result).toBe('1-0');
  });

  it('handles move numbers glued to moves', () => {
    expect(parseMovetext('1.e4 e5 2.Nf3 2...Nc6').tokens.map((t) => t.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
    ]);
  });
});

describe('splitPgn', () => {
  it('splits a multi-game PGN', () => {
    const games = splitPgn(
      '[White "A"]\n[Black "B"]\n\n1. e4 *\n\n\n[White "C"]\n[Black "D"]\r\n\r\n1. d4 *\n',
    );
    expect(games).toHaveLength(2);
    expect(parsePgn(games[1]!).moves[0]?.san).toBe('d4');
  });
});

describe('parseClock', () => {
  it.each([
    ['[%clk 0:00:05]', 5_000],
    ['[%clk 1:30:00]', 5_400_000],
    ['[%clk 0:01:02.3]', 62_300],
    ['no clock', undefined],
  ])('%s → %s', (c, ms) => {
    expect(parseClock(c)).toBe(ms);
  });
});
