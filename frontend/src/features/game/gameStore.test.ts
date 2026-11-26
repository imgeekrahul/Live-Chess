import { START_FEN, type GameState } from '@chess/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore.ts';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const at = '2026-11-27T12:00:00.000Z';

const base: GameState = {
  id: 'g1',
  source: 'replay',
  sourceId: 'g1',
  white: { id: 'w', name: 'White' },
  black: { id: 'b', name: 'Black' },
  initialFen: START_FEN,
  moves: [{ ply: 1, san: 'e4', uci: 'e2e4', fen: AFTER_E4 }],
  fen: AFTER_E4,
  turn: 'black',
  clocks: { updatedAt: at },
  status: 'live',
  result: '*',
  ply: 1,
  updatedAt: at,
};
const e5 = {
  gameId: 'g1',
  ply: 2,
  san: 'e5',
  uci: 'e7e5',
  fen: AFTER_E5,
  clocks: { updatedAt: at },
  at,
};

const s = () => useGameStore.getState();

describe('gameStore', () => {
  beforeEach(() => {
    s().clear();
    useGameStore.setState({ orientation: 'white' });
  });

  it('follows live moves while on the latest ply', () => {
    s().load(base);
    expect(s().viewPly).toBe(1);
    expect(s().applyMove(e5)).toBe('applied');
    expect(s().viewPly).toBe(2);
  });

  it('stays on a past ply when the viewer stepped back', () => {
    s().load(base);
    s().setViewPly(0);
    s().applyMove(e5);
    expect(s().game?.ply).toBe(2);
    expect(s().viewPly).toBe(0);
  });

  it('clamps navigation and ignores events for other games', () => {
    s().load(base);
    s().setViewPly(99);
    expect(s().viewPly).toBe(1);
    s().setViewPly(-3);
    expect(s().viewPly).toBe(0);
    expect(s().applyMove({ ...e5, gameId: 'other' })).toBe('duplicate');
    s().end({ gameId: 'other', result: '1-0' });
    expect(s().game?.status).toBe('live');
  });

  it('flips the board', () => {
    s().flip();
    expect(s().orientation).toBe('black');
  });
});
