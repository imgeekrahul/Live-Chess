import { afterEach, describe, expect, it } from 'vitest';
import { pino } from 'pino';
import { MemoryStore } from '../../store/memoryStore.ts';
import { emptyGame } from '../../test/fixtures.ts';
import type { Store } from '../../store/index.ts';
import { buildServer, type App } from './server.ts';

const env = { NODE_ENV: 'test' as const, WEB_ORIGIN: ['http://localhost:5173'] };
let app: App;

const make = async (store: Store = new MemoryStore()) => {
  app = await buildServer({ env, logger: pino({ level: 'silent' }), store });
  return app;
};

afterEach(async () => {
  await app?.close();
});

describe('HTTP server', () => {
  it('GET /health → ok', async () => {
    const res = await (await make()).inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('GET /ready → 200 when the store answers, 503 when it does not', async () => {
    expect((await (await make()).inject('/ready')).statusCode).toBe(200);
    await app.close();
    const broken = new MemoryStore();
    broken.ping = async () => {
      throw new Error('down');
    };
    const res = await (await make(broken)).inject('/ready');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ checks: { store: false } });
  });

  it('unknown routes return the error envelope', async () => {
    const res = await (await make()).inject('/api/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route GET /api/nope not found' },
    });
  });

  it('allows CORS only for the web origin', async () => {
    const s = await make();
    const ok = await s.inject({ url: '/health', headers: { origin: 'http://localhost:5173' } });
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const bad = await s.inject({ url: '/health', headers: { origin: 'https://evil.example' } });
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('GET /api/games/:id returns the stored state, 404 or 400', async () => {
    const store = new MemoryStore();
    await store.setGame(emptyGame('g_1'));
    const s = await make(store);
    const ok = await s.inject('/api/games/g_1');
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ id: 'g_1', ply: 0 });
    expect(ok.headers['cache-control']).toContain('max-age=1');
    const missing = await s.inject('/api/games/g_2');
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('GAME_NOT_FOUND');
    expect((await s.inject('/api/games/bad%20id')).statusCode).toBe(400);
  });

  it('GET /api/live returns the featured list', async () => {
    const store = new MemoryStore();
    const res = await (await make(store)).inject('/api/live');
    expect(res.json()).toEqual({ featured: [] });
  });
});
