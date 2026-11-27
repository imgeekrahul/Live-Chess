import { describe, expect, it, vi } from 'vitest';
import { START_FEN, type GameState, type RoundInfo } from '@chess/shared';
import { MemoryPubSub, MemoryStore } from './memoryStore.ts';
import { matchesPattern } from './pattern.ts';

const at = '2026-11-26T12:00:00.000Z';
const game = (id = 'g_1'): GameState => ({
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
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('MemoryStore', () => {
  it('round-trips a game without sharing references', async () => {
    const store = new MemoryStore();
    const g = game();
    await store.setGame(g);
    g.white.name = 'mutated';
    const read = await store.getGame('g_1');
    expect(read?.white.name).toBe('W');
    read!.black.name = 'mutated';
    expect((await store.getGame('g_1'))?.black.name).toBe('B');
  });

  it('returns null for unknown and deleted games', async () => {
    const store = new MemoryStore();
    expect(await store.getGame('nope')).toBeNull();
    await store.setGame(game());
    await store.deleteGame('g_1');
    expect(await store.getGame('g_1')).toBeNull();
  });

  it('expires entries after their TTL', async () => {
    let now = 1_000;
    const store = new MemoryStore(() => now);
    await store.setGame(game(), { ttlMs: 500 });
    now = 1_499;
    expect(await store.getGame('g_1')).not.toBeNull();
    now = 1_500;
    expect(await store.getGame('g_1')).toBeNull();
  });
});

describe('MemoryStore rounds and batch reads', () => {
  it('stores rounds with TTL and reads several games in order', async () => {
    let now = 0;
    const store = new MemoryStore(() => now);
    await store.setGame(game('a'));
    await store.setGame(game('b'));
    expect((await store.getGames(['b', 'x', 'a'])).map((g) => g?.id ?? null)).toEqual([
      'b',
      null,
      'a',
    ]);
    const r: RoundInfo = {
      id: 'r',
      eventId: 'e',
      eventName: 'E',
      name: 'R1',
      status: 'finished',
      boards: [{ board: 1, gameId: 'a' }],
      updatedAt: at,
    };
    await store.setRound(r, { ttlMs: 10 });
    expect(await store.getRound('r')).toEqual(r);
    now = 10;
    expect(await store.getRound('r')).toBeNull();
  });
});

describe('MemoryPubSub', () => {
  it('delivers asynchronously to matching patterns only', async () => {
    const ps = new MemoryPubSub();
    const all = vi.fn();
    const one = vi.fn();
    await ps.subscribe('live:*', all);
    await ps.subscribe('live:game:g_2', one);
    void ps.publish('live:game:g_1', { n: 1 });
    expect(all).not.toHaveBeenCalled(); // never synchronous
    await flush();
    expect(all).toHaveBeenCalledWith('live:game:g_1', { n: 1 });
    expect(one).not.toHaveBeenCalled();
  });

  it('stops delivering after unsubscribe', async () => {
    const ps = new MemoryPubSub();
    const h = vi.fn();
    const unsubscribe = await ps.subscribe('a', h);
    await unsubscribe();
    await ps.publish('a', 1);
    await flush();
    expect(h).not.toHaveBeenCalled();
  });

  it('isolates handler errors', async () => {
    const onError = vi.fn();
    const ps = new MemoryPubSub(onError);
    const ok = vi.fn();
    await ps.subscribe('a', () => {
      throw new Error('boom');
    });
    await ps.subscribe('a', ok);
    await ps.publish('a', 1);
    await flush();
    expect(onError).toHaveBeenCalledOnce();
    expect(ok).toHaveBeenCalledOnce();
  });
});

describe('matchesPattern', () => {
  it.each([
    ['live:*', 'live:game:1', true],
    ['live:*', 'other', false],
    ['live:home', 'live:home', true],
    ['live:home', 'live:homes', false],
  ])('%s vs %s → %s', (pattern, channel, expected) => {
    expect(matchesPattern(pattern, channel)).toBe(expected);
  });
});
