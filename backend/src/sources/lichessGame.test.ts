import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameStateSchema, START_FEN } from '@chess/shared';
import { reduceGame } from '../domain/gameState.ts';
import { LichessGameParser, LichessStreamError, pieceInFen } from './lichessGame.ts';

const lines = (name: string): unknown[] =>
  readFileSync(new URL(`../../fixtures/lichess/${name}.ndjson`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as unknown);

const info = (extra: object = {}) => ({
  id: 'abc',
  variant: { key: 'standard' },
  players: {
    white: { user: { id: 'w', name: 'W' }, rating: 2500 },
    black: { user: { id: 'b', name: 'B', title: 'GM' }, rating: 2600 },
  },
  ...extra,
});
const startLine = { fen: START_FEN, wc: 180, bc: 180 };

describe('LichessGameParser (recorded live data)', () => {
  it('rebuilds a finished game: 73 plies, SAN, clocks, result', () => {
    const p = new LichessGameParser('A9xtGFCD');
    for (const l of lines('stream-game-finished')) p.push(l);
    const snap = p.snapshot()!;
    expect(p.finished).toBe(true);
    expect(snap.moves).toHaveLength(73);
    expect(snap).toMatchObject({
      id: 'lichess-A9xtGFCD',
      source: 'lichess-tv',
      result: '1-0',
      termination: 'resignation',
      status: 'finished',
      white: { id: 'lichess-fabsid', name: 'Fabsid', title: 'GM', rating: 2834 },
    });
    expect(snap.moves[0]).toMatchObject({ ply: 1, san: expect.any(String) });
    expect(snap.moves.every((m) => m.clockMs !== undefined)).toBe(true);
    // Final board matches the FEN Lichess reports in its last line.
    const finalFen = (lines('stream-game-finished').at(-1) as { fen: string }).fen;
    expect(snap.moves.at(-1)!.fen.split(' ')[0]).toBe(finalFen.split(' ')[0]);
    // And the reducer accepts it as a valid GameState.
    const { state } = reduceGame(null, snap, '2026-11-26T12:00:00.000Z');
    expect(GameStateSchema.safeParse(state).success).toBe(true);
  });

  it('keeps an ongoing game live with current clocks', () => {
    const p = new LichessGameParser('q0WvI2dT');
    for (const l of lines('stream-game-ongoing')) p.push(l);
    const snap = p.snapshot()!;
    expect(p.finished).toBe(false);
    expect(snap.result).toBe('*');
    expect(snap.status).toBeUndefined();
    expect(snap.moves.length).toBeGreaterThan(30);
    expect(snap.clocks?.whiteMs).toBeGreaterThan(0);
  });
});

describe('LichessGameParser (edge cases)', () => {
  it('assigns the mover clock to each move', () => {
    const p = new LichessGameParser('abc');
    p.push(info());
    p.push(startLine);
    p.push({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      lm: 'e2e4',
      wc: 178,
      bc: 180,
    });
    expect(p.snapshot()!.moves[0]).toMatchObject({ san: 'e4', clockMs: 178_000 });
    expect(p.snapshot()!.clocks).toEqual({ whiteMs: 178_000, blackMs: 180_000 });
  });

  it('accepts king-takes-rook castling notation', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const p = new LichessGameParser('abc');
    p.push(info());
    p.push({ fen });
    p.push({ fen: 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1', lm: 'e1h1' });
    expect(p.snapshot()!.moves[0]).toMatchObject({ san: 'O-O', uci: 'e1g1' });
  });

  it('reads promotions (lm has no piece letter) from the FEN, including underpromotion', () => {
    const p = new LichessGameParser('abc');
    p.push(info());
    p.push({ fen: '8/P6k/8/8/8/8/p6K/8 w - - 0 1' });
    p.push({ fen: 'Q7/7k/8/8/8/8/p6K/8 b - - 0 1', lm: 'a7a8' });
    p.push({ fen: 'Q7/7k/8/8/8/8/7K/n7 w - - 0 2', lm: 'a2a1' });
    expect(p.snapshot()!.moves).toMatchObject([
      { san: 'a8=Q', uci: 'a7a8q' },
      { san: 'a1=N', uci: 'a2a1n' },
    ]);
  });

  it('pieceInFen finds pieces and empty squares', () => {
    expect(pieceInFen(START_FEN, 'e1')).toBe('K');
    expect(pieceInFen(START_FEN, 'd8')).toBe('q');
    expect(pieceInFen(START_FEN, 'e4')).toBeUndefined();
    expect(pieceInFen('Q7/8/8/8/8/8/8/7n w - - 0 1', 'h1')).toBe('n');
  });

  it('throws on an illegal move or a board that does not match', () => {
    const p = new LichessGameParser('abc');
    p.push(info());
    p.push(startLine);
    expect(() => p.push({ fen: START_FEN, lm: 'e2e5' })).toThrow(LichessStreamError);
    const q = new LichessGameParser('abc');
    q.push(startLine);
    expect(() => q.push({ fen: START_FEN, lm: 'e2e4' })).toThrow(/board mismatch/);
  });

  it('maps draws, aborted games, anonymous players and variants', () => {
    const draw = new LichessGameParser('abc');
    draw.push(startLine);
    draw.push(info({ status: { name: 'stalemate' } }));
    expect(draw.snapshot()).toMatchObject({ result: '1/2-1/2', termination: 'stalemate' });

    const aborted = new LichessGameParser('abc');
    aborted.push(startLine);
    aborted.push(info({ status: { name: 'aborted' } }));
    expect(aborted.snapshot()).toMatchObject({
      result: '*',
      status: 'finished',
      termination: 'aborted',
    });

    const anon = new LichessGameParser('abc');
    anon.push(info({ players: { white: { aiLevel: 8 }, black: {} } }));
    expect(anon.snapshot()!.white.name).toBe('Stockfish level 8');
    expect(anon.snapshot()!.black.name).toBe('Anonymous');

    const variant = new LichessGameParser('abc');
    variant.push(info({ variant: { key: 'chess960' } }));
    expect(variant.unsupported).toBe(true);
  });

  it('returns null before the info line', () => {
    expect(new LichessGameParser('abc').snapshot()).toBeNull();
  });
});
