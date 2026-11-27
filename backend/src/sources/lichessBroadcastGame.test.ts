import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reduceGame } from '../domain/gameState.ts';
import { GameStateSchema } from '@chess/shared';
import { broadcastSnapshot, chapterIdOf, playerFromHeaders } from './lichessBroadcastGame.ts';
import { PgnGameSplitter } from './pgnStream.ts';

const games = (() => {
  const s = new PgnGameSplitter();
  const text = readFileSync(
    new URL('../../fixtures/lichess/broadcast-round-stream.pgn', import.meta.url),
    'utf8',
  );
  return [...s.push(text), ...s.flush()];
})();
const ctx = { tourId: 'E3UBW87f', roundId: 'e9QH1cVl' };

describe('broadcastSnapshot (recorded London Chess Classic round)', () => {
  it('converts a live game with players, board, clocks and ids', () => {
    const now = Date.parse('2026-11-27T01:09:00Z');
    const g = broadcastSnapshot(games[0]!, {
      ...ctx,
      nowMs: now,
      extras: new Map([['YimqDWX1', { thinkTimeSec: 510, feds: ['ENG', 'ENG'] }]]),
    });
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g).toMatchObject({ chapterId: 'YimqDWX1', board: 1 });
    expect(g.error).toBeUndefined();
    const snap = g.snapshot;
    expect(snap).toMatchObject({
      id: 'bcast-YimqDWX1',
      source: 'lichess-broadcast',
      eventId: 'bcast-t-E3UBW87f',
      roundId: 'bcast-r-e9QH1cVl',
      result: '*',
      clocksAt: new Date(now - 510_000).toISOString(),
    });
    expect(snap.white).toEqual({
      id: 'fide-2410079',
      name: 'Banerjee, Supratit',
      title: 'IM',
      rating: 2413,
      fideId: 2410079,
      federation: 'ENG',
    });
    expect(snap.moves.length).toBeGreaterThan(80);
    expect(snap.moves[0]).toMatchObject({ san: 'e4', clockMs: 5_457_000 });

    // The reducer accepts it and back-dates the running clock.
    const { state } = reduceGame(null, snap, new Date(now).toISOString());
    expect(GameStateSchema.safeParse(state).success).toBe(true);
    expect(state.clocks.updatedAt).toBe(new Date(now - 510_000).toISOString());
  });

  it('marks finished games and skips variants or games without an id', () => {
    const finished = broadcastSnapshot(
      games[0]!.replace('[Result "*"]', '[Result "1-0"]').replace(/\*$/, '1-0'),
      ctx,
    );
    expect(finished.ok && finished.snapshot.result).toBe('1-0');
    expect(finished.ok && finished.snapshot.clocksAt).toBeUndefined();

    const chess960 = broadcastSnapshot(
      games[0]!.replace('[Variant "Standard"]', '[Variant "Chess960"]'),
      ctx,
    );
    expect(chess960).toEqual({ ok: false, reason: 'unsupported variant Chess960' });

    expect(broadcastSnapshot('[Event "x"]\n\n1. e4 *', ctx)).toMatchObject({ ok: false });
  });
});

describe('header helpers', () => {
  it('finds the chapter id in GameURL or Site', () => {
    expect(chapterIdOf({ GameURL: 'https://lichess.org/broadcast/a/b/e9QH1cVl/YimqDWX1' })).toBe(
      'YimqDWX1',
    );
    expect(chapterIdOf({ Site: 'https://lichess.org/broadcast/a/b/e9QH1cVl/OICsg38d' })).toBe(
      'OICsg38d',
    );
    expect(chapterIdOf({ Site: 'London' })).toBeUndefined();
  });

  it('falls back to a name-based player id without a FIDE id', () => {
    expect(playerFromHeaders({ White: 'Müller, Jörg', WhiteElo: '?' }, 'White')).toEqual({
      id: 'name-muller-jorg',
      name: 'Müller, Jörg',
    });
  });
});
