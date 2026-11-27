import { describe, expect, it, vi } from 'vitest';
import { pino } from 'pino';
import { opera } from '../test/fixtures.ts';
import type { GameSnapshot } from '../domain/gameState.ts';
import { DEFAULT_FIXTURES, ReplaySource, replaySnapshot, simulateClocks } from './replay.ts';
import type { SourceSink } from './types.ts';

describe('simulateClocks', () => {
  it('subtracts think time and adds the increment per side', () => {
    const moves = simulateClocks(opera().moves.slice(0, 4), {
      baseMs: 60_000,
      incrementMs: 2_000,
      thinkMs: 5_000,
    });
    expect(moves.map((m) => m.clockMs)).toEqual([57_000, 57_000, 54_000, 54_000]);
  });

  it('keeps real clocks from the PGN', () => {
    const [first] = opera().moves;
    const out = simulateClocks([{ ...first!, clockMs: 1234 }], {
      baseMs: 1,
      incrementMs: 0,
      thinkMs: 0,
    });
    expect(out[0]!.clockMs).toBe(1234);
  });
});

describe('replaySnapshot', () => {
  const game = opera();
  it('is live until the last ply, then carries the final result', () => {
    const mid = replaySnapshot(game, game.moves, 'opera-game', 2, 10);
    expect(mid).toMatchObject({ id: 'replay-opera-game-2', result: '*' });
    expect(mid.moves).toHaveLength(10);
    expect(mid.white).toEqual({ id: 'replay-opera-game-white', name: 'Paul Morphy' });
    const end = replaySnapshot(game, game.moves, 'opera-game', 2, game.moves.length);
    expect(end).toMatchObject({ result: '1-0', termination: 'checkmate' });
  });
});

describe('ReplaySource', () => {
  it('plays a fixture move by move and features it', async () => {
    vi.useFakeTimers();
    const snaps: GameSnapshot[] = [];
    const sink: SourceSink = {
      ingest: async (s) => void snaps.push(s),
      setFeatured: vi.fn(),
      getDoc: async () => null,
      setDoc: async () => {},
      setRound: async () => {},
    };
    const src = new ReplaySource({
      files: [DEFAULT_FIXTURES[0]!],
      intervalMs: 1000,
      logger: pino({ level: 'silent' }),
    });
    await src.start(sink);
    expect(sink.setFeatured).toHaveBeenCalledWith('replay:opera-game', {
      gameId: 'replay-opera-game-1',
      label: 'Replay · Paris Opera (fixture)',
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(snaps.map((s) => s.moves.length)).toEqual([0, 1, 2, 3]);
    await src.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(snaps).toHaveLength(4);
    vi.useRealTimers();
  });
});
