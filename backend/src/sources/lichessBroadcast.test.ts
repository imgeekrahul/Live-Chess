import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import type { GameSnapshot } from '../domain/gameState.ts';
import { LichessBroadcastSource, roundInfo, selectRounds } from './lichessBroadcast.ts';
import { BroadcastRoundSchema, BroadcastTopSchema, type LichessClient } from './lichessClient.ts';
import { PgnGameSplitter } from './pgnStream.ts';
import type { FeaturedEntry, SourceSink } from './types.ts';
import type { RoundInfo } from '@chess/shared';

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/lichess/${name}`, import.meta.url), 'utf8');
const top = BroadcastTopSchema.parse(JSON.parse(fixture('broadcast-top.json')));
const round = BroadcastRoundSchema.parse(JSON.parse(fixture('broadcast-round.json')));
const games = (() => {
  const s = new PgnGameSplitter();
  return [...s.push(fixture('broadcast-round-stream.pgn')), ...s.flush()];
})();
const logger = pino({ level: 'silent' });

describe('selectRounds', () => {
  it('keeps ongoing rounds at or above the tier, best tier first, capped', () => {
    const picked = selectRounds(top, 4, 3);
    expect(picked.map((r) => r.roundId)).toEqual(['e9QH1cVl', 'N9iUpe7T', 'w9QN8ldM']);
    expect(picked[0]!.label).toBe('London Chess Classic 2026: Challengers · Round 2');
    expect(selectRounds(top, 5, 3).map((r) => r.roundId)).toEqual(['e9QH1cVl']);
  });
});

function fakeClient(streamGames: string[]) {
  let activeTop = top;
  const client = {
    getBroadcastTop: async () => activeTop,
    getBroadcastRound: async () => round,
    async *streamBroadcastRound(id: string, { signal }: { signal: AbortSignal }) {
      if (id === 'e9QH1cVl') yield* streamGames;
      await new Promise((r) => signal.addEventListener('abort', r, { once: true }));
      throw signal.reason;
    },
  };
  return {
    client: client as unknown as LichessClient,
    setTop: (t: typeof top) => (activeTop = t),
  };
}

function recordingSink() {
  const ingested: GameSnapshot[] = [];
  const featured = new Map<string, FeaturedEntry | null>();
  const rounds: RoundInfo[] = [];
  const sink: SourceSink = {
    ingest: async (s) => void ingested.push(s),
    setFeatured: (slot, e) => void featured.set(slot, e),
    setRound: async (r) => void rounds.push(r),
  };
  return { sink, ingested, featured, rounds };
}

describe('LichessBroadcastSource', () => {
  it('ingests every game of a followed round and features its lowest live board', async () => {
    // Board 1 finishes in the last update: the featured board should move to board 2.
    const board1Finished = games[0]!
      .replace('[Result "*"]', '[Result "0-1"]')
      .replace(/\*$/, '0-1');
    const { client } = fakeClient([...games, board1Finished]);
    const { sink, ingested, featured, rounds } = recordingSink();
    const src = new LichessBroadcastSource({ client, logger, minTier: 5, pollMs: 60_000 });
    await src.start(sink);
    await sleep(50);

    expect(src.roundIds).toEqual(['e9QH1cVl']);
    // One setRound per newly seen board; the last lists all 5 in board order.
    expect(rounds).toHaveLength(5);
    expect(rounds.at(-1)).toMatchObject({
      id: 'bcast-r-e9QH1cVl',
      eventId: 'bcast-t-E3UBW87f',
      eventName: 'London Chess Classic 2026: Challengers',
      name: 'Round 2',
      status: 'live',
    });
    expect(rounds.at(-1)!.boards.map((b) => b.board)).toEqual([1, 2, 3, 4, 5]);
    expect(ingested).toHaveLength(8);
    expect(new Set(ingested.map((s) => s.id)).size).toBe(5);
    // Think time from the round JSON was applied to the first sighting only.
    expect(ingested[0]!.clocksAt).toBeDefined();
    expect(ingested.at(-1)!.clocksAt).toBeUndefined();
    expect(ingested.at(-1)!.white.federation).toBe('ENG'); // kept on later updates
    expect(featured.get('broadcast:e9QH1cVl')).toEqual({
      gameId: 'bcast-OICsg38d',
      label: 'London Chess Classic 2026: Challengers · Round 2',
    });
    await src.stop();
  });

  it('stops a round and clears its slot once it is no longer ongoing', async () => {
    const { client, setTop } = fakeClient(games);
    const { sink, featured, rounds } = recordingSink();
    const src = new LichessBroadcastSource({ client, logger, minTier: 5, pollMs: 60_000 });
    await src.start(sink);
    await sleep(50);
    expect(featured.get('broadcast:e9QH1cVl')?.gameId).toBe('bcast-YimqDWX1');

    setTop({
      ...top,
      active: top.active.map((a) => ({ ...a, round: { ...a.round, ongoing: false } })),
    });
    await src.pollOnce(sink);
    await sleep(20);
    expect(featured.get('broadcast:e9QH1cVl')).toBeNull();
    expect(rounds.at(-1)).toMatchObject({ status: 'finished' });
    expect(rounds.at(-1)!.boards).toHaveLength(5);
    expect(src.roundIds).toEqual([]);
    await src.stop();
  });
});

describe('roundInfo', () => {
  it('sorts boards and carries the source link', () => {
    const r = roundInfo(
      {
        roundId: 'R',
        tourId: 'T',
        tourName: 'Open',
        roundName: 'Round 3',
        label: 'x',
        tier: 4,
        url: 'https://lichess.org/broadcast/a/b/R',
      },
      new Map([
        [2, { gameId: 'g2' }],
        [1, { gameId: 'g1' }],
      ]),
      'live',
      new Date('2026-11-27T12:00:00Z'),
    );
    expect(r).toEqual({
      id: 'bcast-r-R',
      eventId: 'bcast-t-T',
      eventName: 'Open',
      name: 'Round 3',
      status: 'live',
      sourceUrl: 'https://lichess.org/broadcast/a/b/R',
      boards: [
        { board: 1, gameId: 'g1' },
        { board: 2, gameId: 'g2' },
      ],
      updatedAt: '2026-11-27T12:00:00.000Z',
    });
  });
});
