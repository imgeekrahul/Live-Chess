import { describe, expect, it } from 'vitest';
import { START_FEN } from './constants.ts';
import { GameStateSchema, type GameState } from './game.ts';

const now = '2026-11-26T12:00:00.000Z';

function game(overrides: Partial<GameState> = {}): GameState {
  return {
    id: 'g_1',
    source: 'replay',
    sourceId: 'fixture-1',
    white: { id: 'p_w', name: 'White Player', title: 'GM', rating: 2800 },
    black: { id: 'p_b', name: 'Black Player', rating: 2750 },
    initialFen: START_FEN,
    moves: [
      {
        ply: 1,
        san: 'e4',
        uci: 'e2e4',
        fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        clockMs: 5_400_000,
      },
    ],
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    turn: 'black',
    clocks: { whiteMs: 5_400_000, blackMs: 5_400_000, updatedAt: now },
    status: 'live',
    result: '*',
    ply: 1,
    updatedAt: now,
    ...overrides,
  };
}

describe('GameStateSchema', () => {
  it('accepts a valid live game', () => {
    expect(GameStateSchema.safeParse(game()).success).toBe(true);
  });

  it('rejects ply that does not match the move count', () => {
    const r = GameStateSchema.safeParse(game({ ply: 2 }));
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['ply']);
  });

  it('rejects malformed UCI moves', () => {
    const g = game();
    const bad = { ...g, moves: [{ ...g.moves[0]!, uci: 'e2-e4' }] };
    expect(GameStateSchema.safeParse(bad).success).toBe(false);
  });
});
