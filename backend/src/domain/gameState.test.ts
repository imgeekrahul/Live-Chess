import { describe, expect, it } from 'vitest';
import { GameStateSchema, type MoveRecord } from '@chess/shared';
import { opera, snapshot } from '../test/fixtures.ts';
import { clocksFromMoves, moverOf, reduceGame, toSummary } from './gameState.ts';

const T1 = '2026-11-26T12:00:00.000Z';
const T2 = '2026-11-26T12:00:05.000Z';
const T3 = '2026-11-26T12:00:09.000Z';
const all = opera().moves;
const withClocks = (ms: number[]): MoveRecord[] =>
  all.slice(0, ms.length).map((m, i) => ({ ...m, clockMs: ms[i]! }));

describe('reduceGame', () => {
  it('creates a valid state from the first snapshot, with no events', () => {
    const { state, events } = reduceGame(null, snapshot({ moves: all.slice(0, 3) }), T1);
    expect(GameStateSchema.safeParse(state).success).toBe(true);
    expect(events).toEqual([]);
    expect(state).toMatchObject({ ply: 3, turn: 'black', status: 'live', updatedAt: T1 });
    expect(state.fen).toBe(all[2]!.fen);
    expect(state.moves.every((m) => m.at === T1)).toBe(true);
  });

  it('emits one game:move per appended ply, keeping earlier receive times', () => {
    const prev = reduceGame(null, snapshot({ moves: all.slice(0, 2) }), T1).state;
    const { state, events } = reduceGame(prev, snapshot({ moves: all.slice(0, 4) }), T2);
    expect(events.map((e) => e.event)).toEqual(['game:move', 'game:move']);
    expect(events.map((e) => e.event === 'game:move' && e.payload.ply)).toEqual([3, 4]);
    expect(state.moves[0]!.at).toBe(T1);
    expect(state.moves[3]!.at).toBe(T2);
  });

  it('emits game:reset on a correction', () => {
    const prev = reduceGame(null, snapshot({ moves: all.slice(0, 5) }), T1).state;
    const { state, events } = reduceGame(prev, snapshot({ moves: all.slice(0, 4) }), T2);
    expect(events).toEqual([{ event: 'game:reset', payload: { gameId: 'g_1', state } }]);
    expect(state.ply).toBe(4);
  });

  it('emits nothing and keeps timestamps when the snapshot repeats', () => {
    const prev = reduceGame(null, snapshot({ moves: all.slice(0, 5) }), T1).state;
    const next = reduceGame(prev, snapshot({ moves: all.slice(0, 5) }), T2);
    expect(next.events).toEqual([]);
    expect(next.state).toEqual(prev);
  });

  it('emits the final move then game:end when the game finishes', () => {
    const prev = reduceGame(null, snapshot({ moves: all.slice(0, 32) }), T1).state;
    const { state, events } = reduceGame(
      prev,
      snapshot({ moves: all, result: '1-0', termination: 'checkmate' }),
      T2,
    );
    expect(events.map((e) => e.event)).toEqual(['game:move', 'game:end']);
    expect(events[1]).toEqual({
      event: 'game:end',
      payload: { gameId: 'g_1', result: '1-0', termination: 'checkmate' },
    });
    expect(state.status).toBe('finished');
  });

  it('emits game:meta when players change', () => {
    const prev = reduceGame(null, snapshot(), T1).state;
    const { events } = reduceGame(
      prev,
      snapshot({ white: { id: 'w', name: 'White', rating: 2800 } }),
      T2,
    );
    expect(events.map((e) => e.event)).toEqual(['game:meta']);
  });

  it('derives clocks from move clocks and timestamps them at the latest change', () => {
    const prev = reduceGame(null, snapshot({ moves: withClocks([60_000, 59_000]) }), T1).state;
    expect(prev.clocks).toEqual({ whiteMs: 60_000, blackMs: 59_000, updatedAt: T1 });
    const { state, events } = reduceGame(
      prev,
      snapshot({ moves: withClocks([60_000, 59_000, 57_000]) }),
      T2,
    );
    expect(state.clocks).toEqual({ whiteMs: 57_000, blackMs: 59_000, updatedAt: T2 });
    expect(events[0]?.event === 'game:move' && events[0].payload.clocks).toEqual(state.clocks);
  });

  it('prefers explicit snapshot clocks and updates the timestamp when only clocks change', () => {
    const moves = all.slice(0, 2);
    const prev = reduceGame(
      null,
      snapshot({ moves, clocks: { whiteMs: 1000, blackMs: 2000 } }),
      T1,
    ).state;
    const same = reduceGame(
      prev,
      snapshot({ moves, clocks: { whiteMs: 1000, blackMs: 2000 } }),
      T2,
    ).state;
    expect(same.clocks.updatedAt).toBe(T1);
    const changed = reduceGame(
      prev,
      snapshot({ moves, clocks: { whiteMs: 900, blackMs: 2000 } }),
      T3,
    ).state;
    expect(changed.clocks).toEqual({ whiteMs: 900, blackMs: 2000, updatedAt: T3 });
  });
});

describe('helpers', () => {
  it('moverOf reads the side from the FEN after the move', () => {
    expect(moverOf(all[0]!)).toBe('white');
    expect(moverOf(all[1]!)).toBe('black');
  });

  it('clocksFromMoves returns the latest clock per side up to a ply', () => {
    const ms = withClocks([100, 90, 80, 70]);
    expect(clocksFromMoves(ms)).toEqual({ whiteMs: 80, blackMs: 70 });
    expect(clocksFromMoves(ms, 3)).toEqual({ whiteMs: 80, blackMs: 90 });
    expect(clocksFromMoves(all.slice(0, 2))).toEqual({});
  });

  it('toSummary carries last move and label', () => {
    const { state } = reduceGame(null, snapshot({ moves: all.slice(0, 3) }), T1);
    expect(toSummary(state, 'Replay')).toMatchObject({
      gameId: 'g_1',
      lastMove: all[2]!.uci,
      ply: 3,
      label: 'Replay',
    });
  });
});
