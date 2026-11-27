import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { pino } from 'pino';
import type { GameSnapshot } from '../domain/gameState.ts';
import { LichessClient, type TvChannels } from './lichessClient.ts';
import { LichessTvSource } from './lichessTv.ts';
import { tvCatalogEntry, tvRound } from './lichessTv.ts';
import type { SourceSink } from './types.ts';

const logger = pino({ level: 'silent' });
const finished = readFileSync(
  new URL('../../fixtures/lichess/stream-game-finished.ndjson', import.meta.url),
  'utf8',
);

/** Fake fetch: channels JSON is configurable; game streams serve the recorded finished game. */
function fakeLichess(channels: () => TvChannels) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: init?.headers as Record<string, string> });
    if (url.endsWith('/api/tv/channels')) return Response.json(channels());
    if (url.includes('/api/stream/game/')) return new Response(finished);
    return new Response('', { status: 404 });
  });
  const client = new LichessClient({
    baseUrl: 'https://lichess.test',
    userAgent: 'Test/1',
    token: 'secret',
    logger,
    fetch: fetchFn as typeof fetch,
    minIntervalMs: 0,
  });
  return { client, calls };
}

function sink() {
  const snaps: GameSnapshot[] = [];
  const featured = new Map<string, unknown>();
  const s: SourceSink = {
    ingest: async (snap) => void snaps.push(snap),
    setFeatured: (slot, entry) => void featured.set(slot, entry),
    getDoc: async () => null,
    setDoc: async () => {},
    setRound: async () => {},
  };
  return { s, snaps, featured };
}

describe('LichessTvSource', () => {
  it('features each channel game and streams it once, even if shared by two channels', async () => {
    const { client, calls } = fakeLichess(() => ({
      best: { gameId: 'A9xtGFCD' },
      blitz: { gameId: 'A9xtGFCD' },
      rapid: { gameId: 'other123' },
    }));
    const { s, snaps, featured } = sink();
    const src = new LichessTvSource({
      client,
      channels: ['best', 'blitz', 'rapid'],
      logger,
      coalesceMs: 1,
    });
    await src.pollOnce(s);
    expect(featured.get('tv:best')).toEqual({
      gameId: 'lichess-A9xtGFCD',
      label: 'Lichess TV · Top rated',
    });
    expect(featured.get('tv:blitz')).toEqual({
      gameId: 'lichess-A9xtGFCD',
      label: 'Lichess TV · Blitz',
    });
    expect(src.trackedIds.sort()).toEqual(['A9xtGFCD', 'other123']);
    await vi.waitFor(() => expect(src.trackedIds).toEqual([])); // both streams end with a finished game
    expect(calls.filter((c) => c.url.includes('/stream/game/A9xtGFCD'))).toHaveLength(1);
    expect(snaps.at(-1)).toMatchObject({ result: '1-0', status: 'finished' });
    await src.stop();
  });

  it('sends the User-Agent and token, and switches slots when the channel game changes', async () => {
    let id = 'A9xtGFCD';
    const { client, calls } = fakeLichess(() => ({ blitz: { gameId: id } }));
    const { s, featured } = sink();
    const src = new LichessTvSource({ client, channels: ['blitz'], logger, coalesceMs: 1 });
    await src.pollOnce(s);
    expect(calls[0]!.headers).toMatchObject({
      'user-agent': 'Test/1',
      authorization: 'Bearer secret',
    });
    id = 'newgame1';
    await src.pollOnce(s);
    expect(featured.get('tv:blitz')).toMatchObject({ gameId: 'lichess-newgame1' });
    await src.stop();
  });
});

describe('LichessClient', () => {
  it('pauses all requests after a 429', async () => {
    let n = 0;
    const fetchFn = vi.fn(async () =>
      ++n === 1 ? new Response('', { status: 429 }) : Response.json({}),
    );
    const client = new LichessClient({
      baseUrl: 'https://lichess.test',
      userAgent: 'Test/1',
      logger,
      fetch: fetchFn as typeof fetch,
      rateLimitCooldownMs: 80,
    });
    const signal = new AbortController().signal;
    await expect(client.getTvChannels(signal)).rejects.toMatchObject({ status: 429 });
    const t0 = Date.now();
    await client.getTvChannels(signal);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(70);
  });

  it('spaces out request starts to avoid burst rate limits', async () => {
    const starts: number[] = [];
    const client = new LichessClient({
      baseUrl: 'https://lichess.test',
      userAgent: 'Test/1',
      logger,
      fetch: (async () => {
        starts.push(Date.now());
        return Response.json({});
      }) as typeof fetch,
      minIntervalMs: 40,
    });
    const signal = new AbortController().signal;
    await Promise.all([1, 2, 3].map(() => client.getTvChannels(signal)));
    expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(35);
    expect(starts[2]! - starts[1]!).toBeGreaterThanOrEqual(35);
  });

  it('caps concurrent streams; a queued stream starts when one ends, aborted waiters are skipped', async () => {
    const client = new LichessClient({
      baseUrl: 'https://lichess.test',
      userAgent: 'Test/1',
      logger,
      minIntervalMs: 0,
      maxStreams: 2,
      fetch: (async () =>
        new Response(
          new ReadableStream({
            start: (c) => c.enqueue(new TextEncoder().encode('{}\n')),
          }),
        )) as typeof fetch,
    });
    const open = new AbortController().signal;
    const stream = (signal: AbortSignal) => client.streamGame('x', { signal, stallMs: 5_000 });
    const s1 = stream(open);
    const s2 = stream(open);
    await s1.next();
    await s2.next();
    expect(client.openStreams).toBe(2);

    const aborted = new AbortController();
    const waitingAborted = stream(aborted.signal).next();
    const waitingOk = stream(open).next();
    aborted.abort(new Error('stop'));
    await expect(waitingAborted).rejects.toThrow('stop');

    // Consumer stops stream 1: its slot goes to the live waiter, not the aborted one.
    await s1.return(undefined);
    await expect(waitingOk).resolves.toMatchObject({ done: false });
    expect(client.openStreams).toBe(2);
    await s2.return(undefined);
  });
});

describe('Lichess TV as a match', () => {
  it('has one catalog entry and a round whose boards follow channel order', () => {
    expect(tvCatalogEntry(['best', 'blitz'])).toMatchObject({
      id: 'lichess-tv',
      source: 'lichess-tv',
      info: { format: 'Top rated · Blitz' },
      round: { id: 'lichess-tv-now', ongoing: true },
    });
    const r = tvRound(
      ['best', 'blitz', 'rapid'],
      new Map([
        ['rapid', 'R1'],
        ['best', 'B1'],
        ['blitz', 'B1'],
      ]),
    );
    expect(r.boards).toEqual([
      { board: 1, gameId: 'lichess-B1' },
      { board: 3, gameId: 'lichess-R1' },
    ]);
  });
});
