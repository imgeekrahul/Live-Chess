import { DOCS, SETTINGS_CHANNEL, type CatalogEntry } from '@chess/shared';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryPubSub, MemoryStore } from '../../store/memoryStore.ts';
import { applyPatch, createSessionToken, readCookie, verifySessionToken } from './admin.ts';
import { buildServer, type App } from './server.ts';

const SECRET = 'x'.repeat(40);
const PASSWORD = 'correct horse battery';
const entry = (id: string, tier = 4): CatalogEntry => ({
  id,
  source: 'lichess-broadcast',
  name: `Event ${id}`,
  tier,
  info: {},
  round: { id: `bcast-r-${id}`, name: 'Round 1', ongoing: true },
  updatedAt: '2026-11-27T12:00:00.000Z',
});

let app: App | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function setup(adminEnabled = true) {
  const store = new MemoryStore();
  const pubsub = new MemoryPubSub();
  await store.setDoc(DOCS.catalog('lichess-broadcast'), [entry('a', 5), entry('b', 3)]);
  app = await buildServer({
    env: {
      NODE_ENV: 'test',
      WEB_ORIGIN: ['http://localhost:5173'],
      LICHESS_BROADCAST_MIN_TIER: 4,
      ...(adminEnabled && { ADMIN_PASSWORD: PASSWORD, ADMIN_SESSION_SECRET: SECRET }),
    },
    logger: pino({ level: 'silent' }),
    store,
    pubsub,
  });
  return { app, store, pubsub };
}

async function login(a: App) {
  const res = await a.inject({
    method: 'POST',
    url: '/api/admin/login',
    payload: { password: PASSWORD },
  });
  expect(res.statusCode).toBe(200);
  const setCookie = String(res.headers['set-cookie']);
  expect(setCookie).toMatch(/HttpOnly; SameSite=Strict/);
  return setCookie.split(';')[0]!;
}

describe('session tokens', () => {
  it('verify only with the right secret and before expiry', () => {
    const t = createSessionToken(SECRET, 1_000);
    expect(verifySessionToken(t, SECRET, 2_000)).toBe(true);
    expect(verifySessionToken(t, 'y'.repeat(40), 2_000)).toBe(false);
    expect(verifySessionToken(t, SECRET, 1_000 + 12 * 3600_000)).toBe(false);
    const tampered = t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A');
    expect(verifySessionToken(tampered, SECRET, 2_000)).toBe(false);
    expect(verifySessionToken(undefined, SECRET, 2_000)).toBe(false);
    expect(readCookie('a=1; lb_admin=tok%2E1; b=2', 'lb_admin')).toBe('tok.1');
  });
});

describe('applyPatch', () => {
  it('sets, clears with null, and keeps one featured match (which is made visible)', () => {
    let s = applyPatch({}, 'a', { featured: true, displayName: 'A!' });
    s = applyPatch(s, 'b', { featured: true, visible: false });
    expect(s.a).toEqual({ featured: false, displayName: 'A!', visible: true });
    expect(s.b).toEqual({ featured: true, visible: true });
    s = applyPatch(s, 'a', { displayName: null, order: 2, visible: null });
    expect(s.a).toEqual({ featured: false, order: 2 });
  });
});

describe('admin API', () => {
  it('is disabled without configuration', async () => {
    const { app: a } = await setup(false);
    expect(
      (await a.inject({ method: 'POST', url: '/api/admin/login', payload: { password: 'x' } }))
        .statusCode,
    ).toBe(503);
    expect((await a.inject('/api/admin/matches')).statusCode).toBe(503);
  });

  it('needs a session, rejects wrong passwords and rate-limits them', async () => {
    const { app: a } = await setup();
    expect((await a.inject('/api/admin/matches')).statusCode).toBe(401);
    for (let i = 0; i < 5; i++) {
      const res = await a.inject({
        method: 'POST',
        url: '/api/admin/login',
        payload: { password: 'nope' },
      });
      expect(res.statusCode).toBe(401);
    }
    const blocked = await a.inject({
      method: 'POST',
      url: '/api/admin/login',
      payload: { password: PASSWORD },
    });
    expect(blocked.statusCode).toBe(429);
  });

  it('lists every match with effective visibility, and a PATCH shows it on the site at once', async () => {
    const { app: a, pubsub } = await setup();
    const cookie = await login(a);
    expect((await a.inject({ url: '/api/admin/session', headers: { cookie } })).statusCode).toBe(
      200,
    );

    const list = (await a.inject({ url: '/api/admin/matches', headers: { cookie } })).json<{
      matches: { entry: { id: string }; visible: boolean }[];
    }>();
    expect(list.matches.map((m) => [m.entry.id, m.visible])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(
      (await a.inject('/api/matches'))
        .json<{ matches: { id: string }[] }>()
        .matches.map((m) => m.id),
    ).toEqual(['a']);

    const woken: unknown[] = [];
    await pubsub.subscribe(SETTINGS_CHANNEL, (_c, m) => woken.push(m));
    const res = await a.inject({
      method: 'PATCH',
      url: '/api/admin/matches/b',
      headers: { cookie },
      payload: { visible: true, category: 'team' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ settings: { visible: true, category: 'team' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(woken).toEqual([{ matchId: 'b' }]);
    const shown = (await a.inject('/api/matches')).json<{
      matches: { id: string; category: string }[];
    }>().matches;
    expect(shown.map((m) => [m.id, m.category])).toEqual([
      ['a', 'elite'],
      ['b', 'team'],
    ]);
  });

  it('validates PATCH bodies and unknown matches', async () => {
    const { app: a } = await setup();
    const cookie = await login(a);
    const bad = await a.inject({
      method: 'PATCH',
      url: '/api/admin/matches/a',
      headers: { cookie },
      payload: { visible: 'yes' },
    });
    expect(bad.statusCode).toBe(400);
    const extra = await a.inject({
      method: 'PATCH',
      url: '/api/admin/matches/a',
      headers: { cookie },
      payload: { hack: 1 },
    });
    expect(extra.statusCode).toBe(400);
    const unknown = await a.inject({
      method: 'PATCH',
      url: '/api/admin/matches/zzz',
      headers: { cookie },
      payload: { visible: true },
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('logout clears the cookie', async () => {
    const { app: a } = await setup();
    const res = await a.inject({ method: 'POST', url: '/api/admin/logout' });
    expect(String(res.headers['set-cookie'])).toMatch(/lb_admin=; .*Max-Age=0/);
  });

  it('GET /api/admin/rounds/:id includes boards hidden from viewers', async () => {
    const { app: a, store } = await setup();
    const { emptyGame, round } = await import('../../test/fixtures.ts');
    await store.setGame(emptyGame('g1'));
    await store.setGame(emptyGame('g2'));
    await store.setRound(
      round(
        [
          { board: 1, gameId: 'g1' },
          { board: 2, gameId: 'g2' },
        ],
        { id: 'r1', eventId: 'a' },
      ),
    );
    await store.setDoc(DOCS.settings, { a: { hiddenBoards: [2] } });
    const cookie = await login(a);
    expect((await a.inject('/api/rounds/r1')).json<{ games: unknown[] }>().games).toHaveLength(1);
    expect((await a.inject('/api/admin/rounds/r1')).statusCode).toBe(401);
    expect(
      (await a.inject({ url: '/api/admin/rounds/r1', headers: { cookie } })).json<{
        games: unknown[];
      }>().games,
    ).toHaveLength(2);
  });
});
