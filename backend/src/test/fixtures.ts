import { readFileSync } from 'node:fs';
import { START_FEN, type GameState, type RoundInfo } from '@chess/shared';
import type { GameSnapshot } from '../domain/gameState.ts';
import { parsePgn } from '../domain/pgn.ts';

export const fixture = (name: string): string =>
  readFileSync(new URL(`../../fixtures/${name}.pgn`, import.meta.url), 'utf8');

export const opera = () => parsePgn(fixture('opera-game'));

export function snapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    id: 'g_1',
    source: 'replay',
    sourceId: 'g_1',
    white: { id: 'w', name: 'White' },
    black: { id: 'b', name: 'Black' },
    initialFen: START_FEN,
    moves: [],
    result: '*',
    ...overrides,
  };
}

export function emptyGame(id = 'g_1'): GameState {
  const at = '2026-11-26T12:00:00.000Z';
  return {
    id,
    source: 'replay',
    sourceId: id,
    white: { id: 'w', name: 'W' },
    black: { id: 'b', name: 'B' },
    initialFen: START_FEN,
    moves: [],
    fen: START_FEN,
    turn: 'white',
    clocks: { updatedAt: at },
    status: 'live',
    result: '*',
    ply: 0,
    updatedAt: at,
  };
}

export function round(
  boards: { board: number; gameId: string }[] = [],
  overrides: Partial<RoundInfo> = {},
): RoundInfo {
  return {
    id: 'r_1',
    eventId: 'e_1',
    eventName: 'Test Open',
    name: 'Round 1',
    status: 'live',
    boards,
    updatedAt: '2026-11-27T12:00:00.000Z',
    ...overrides,
  };
}
