import { DOCS, type CatalogEntry } from '@chess/shared';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../../store/memoryStore.ts';
import { emptyGame, round } from '../../test/fixtures.ts';
import { buildServer, type App } from './server.ts';

let app: App | undefined;
afterEach(async () => {
  await app?.close();
});

const entry = (id: string, tier: number): CatalogEntry => ({
  id,
  source: 'lichess-broadcast',
  name: `Event ${id}`,
  tier,
  info: { location: 'London' },
  round: { id: `r-${id}`, name: 'Round 2', ongoing: true },
  updatedAt: '2026-11-27T12:00:00.000Z',
});

async function setup() {
  const store = new MemoryStore();
  await store.setDoc(DOCS.catalog('lichess-broadcast'), [entry('a', 5), entry('hidden', 3)]);
  await store.setDoc(DOCS.settings, { a: { hiddenBoards: [2] } });
  await store.setGame({ ...emptyGame('g1'), roundId: 'r-a', eventId: 'a' });
  await store.setGame({ ...emptyGame('g2'), roundId: 'r-a', eventId: 'a' });
  await store.setRound(
    round(
      [
        { board: 1, gameId: 'g1' },
        { board: 2, gameId: 'g2' },
      ],
      { id: 'r-a', eventId: 'a' },
    ),
  );
  await store.setDoc(DOCS.event('a'), {
    rounds: [
      { id: 'r-x', name: 'Round 1', status: 'finished' },
      { id: 'r-a', name: 'Round 2', status: 'live' },
    ],
  });
  app = await buildServer({
    env: { NODE_ENV: 'test', WEB_ORIGIN: ['http://x.test'], LICHESS_BROADCAST_MIN_TIER: 4 },
    logger: pino({ level: 'silent' }),
    store,
  });
  return { app, store };
}

describe('match endpoints', () => {
  it('GET /api/matches lists visible matches with board counts', async () => {
    const { app: a } = await setup();
    const res = await a.inject('/api/matches');
    expect(res.statusCode).toBe(200);
    const { matches } = res.json<{ matches: Record<string, unknown>[] }>();
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      id: 'a',
      boards: 1,
      liveBoards: 1,
      round: { number: 2, total: 2 },
      meta: 'London',
    });
  });

  it('GET /api/matches/:id returns rounds; hidden or unknown matches are 404', async () => {
    const { app: a } = await setup();
    const res = (await a.inject('/api/matches/a')).json<{
      currentRoundId: string;
      rounds: unknown[];
    }>();
    expect(res.currentRoundId).toBe('r-a');
    expect(res.rounds).toHaveLength(2);
    expect((await a.inject('/api/matches/hidden')).statusCode).toBe(404);
    expect((await a.inject('/api/matches/bad%20id')).statusCode).toBe(400);
  });

  it('standings come from the stored doc, 404 when absent', async () => {
    const { app: a, store } = await setup();
    expect((await a.inject('/api/matches/a/standings')).statusCode).toBe(404);
    await store.setDoc(DOCS.standings('a'), {
      players: [{ rank: 1, name: 'X', played: 1, score: 1 }],
      updatedAt: '2026-11-27T12:00:00.000Z',
    });
    expect((await a.inject('/api/matches/a/standings')).json()).toMatchObject({
      players: [{ rank: 1, name: 'X' }],
    });
  });

  it('GET /api/rounds/:id leaves out boards the admin hid', async () => {
    const { app: a } = await setup();
    const res = (await a.inject('/api/rounds/r-a')).json<{ games: { gameId: string }[] }>();
    expect(res.games.map((g) => g.gameId)).toEqual(['g1']);
  });
});
