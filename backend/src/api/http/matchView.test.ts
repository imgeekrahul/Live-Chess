import type { CatalogEntry } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import { emptyGame, round } from '../../test/fixtures.ts';
import {
  isCurrent,
  metaLine,
  sortMatches,
  summarize,
  topPlayers,
  visibleBoards,
} from './matchView.ts';

const entry = (id: string, over: Partial<CatalogEntry> = {}): CatalogEntry => ({
  id,
  source: 'lichess-broadcast',
  name: `Event ${id}`,
  tier: 4,
  info: { format: '10 player Round-Robin', location: 'London', timeControl: '90 min + 30 s' },
  round: { id: `r-${id}`, name: 'Round 2', ongoing: true },
  updatedAt: '2026-11-27T12:00:00.000Z',
  ...over,
});

const game = (
  id: string,
  w: [string, number],
  b: [string, number],
  status: 'live' | 'finished' = 'live',
) => ({
  ...emptyGame(id),
  status,
  white: { id: `p-${w[0]}`, name: w[0], rating: w[1] },
  black: { id: `p-${b[0]}`, name: b[0], rating: b[1] },
});

describe('matchView', () => {
  it('summarizes a match: name override, round x of y, counts, top players, meta', () => {
    const games = [
      game('g1', ['Svane, Rasmus', 2622], ['Fernandez, Daniel', 2526]),
      game('g2', ['Yip, Carissa', 2453], ['Jumabayev, Rinat', 2574], 'finished'),
    ];
    const r = round(
      [
        { board: 1, gameId: 'g1' },
        { board: 2, gameId: 'g2' },
        { board: 3, gameId: 'g3' },
      ],
      { id: 'r-a' },
    );
    const s = summarize(
      entry('a'),
      { displayName: 'London Classic', hiddenBoards: [3] },
      r,
      games,
      [
        { id: 'r-x', name: 'Round 1', status: 'finished' },
        { id: 'r-a', name: 'Round 2', status: 'live' },
        { id: 'r-z', name: 'Round 3', status: 'upcoming' },
      ],
    );
    expect(s).toMatchObject({
      id: 'a',
      name: 'London Classic',
      category: 'open',
      status: 'live',
      round: { id: 'r-a', name: 'Round 2', number: 2, total: 3 },
      meta: '10 player Round-Robin · London · 90 min + 30 s',
      topPlayers: ['Svane 2622', 'Jumabayev 2574', 'Fernandez 2526'],
      boards: 2,
      liveBoards: 1,
    });
    expect(summarize(entry('b'), undefined, null, [], null)).toMatchObject({
      boards: null,
      liveBoards: null,
      round: { name: 'Round 2' },
    });
  });

  it('orders featured, then admin order, then live, then tier', () => {
    const rows = [
      { entry: entry('low', { tier: 3 }) },
      { entry: entry('soon', { tier: 5, round: { id: 'r', name: 'R1', ongoing: false } }) },
      { entry: entry('high', { tier: 5 }) },
      { entry: entry('ordered', { tier: 3 }), settings: { order: 1 } },
      { entry: entry('star', { tier: 3 }), settings: { featured: true } },
    ];
    expect(sortMatches(rows).map((r) => r.entry.id)).toEqual([
      'star',
      'ordered',
      'high',
      'low',
      'soon',
    ]);
  });

  it('helpers', () => {
    expect(metaLine(entry('m', { info: { location: 'Oslo' } }))).toBe('Oslo');
    expect(
      visibleBoards(
        round([
          { board: 1, gameId: 'a' },
          { board: 2, gameId: 'b' },
        ]),
        { hiddenBoards: [1] },
      ),
    ).toEqual([{ board: 2, gameId: 'b' }]);
    expect(topPlayers([game('g', ['A, x', 2000], ['B, y', 2100])], 1)).toEqual(['B 2100']);
  });

  it('lists upcoming rounds only within 24 h', () => {
    const now = Date.parse('2026-11-27T12:00:00Z');
    const at = (h: number) =>
      entry('u', { round: { id: 'r', name: 'R', ongoing: false, startsAt: now + h * 3600_000 } });
    expect(isCurrent(entry('live'), now)).toBe(true);
    expect(isCurrent(at(5), now)).toBe(true);
    expect(isCurrent(at(30), now)).toBe(false);
    expect(isCurrent(at(-10), now)).toBe(false);
    expect(isCurrent(entry('x', { round: { id: 'r', name: 'R', ongoing: false } }), now)).toBe(
      false,
    );
  });
});
