import { describe, expect, it } from 'vitest';
import { defaultCategory, isVisible, type CatalogEntry } from './matches.ts';

const entry = (over: Partial<CatalogEntry> = {}): CatalogEntry => ({
  id: 'bcast-t-x',
  source: 'lichess-broadcast',
  name: 'Some Open 2026',
  tier: 4,
  info: {},
  round: { id: 'bcast-r-y', name: 'Round 1', ongoing: true },
  updatedAt: '2026-11-27T12:00:00.000Z',
  ...over,
});

describe('isVisible (D-88)', () => {
  it('uses the admin choice first, then TV on, then the tier threshold', () => {
    expect(isVisible(entry({ tier: 3 }), undefined, 4)).toBe(false);
    expect(isVisible(entry({ tier: 4 }), undefined, 4)).toBe(true);
    expect(isVisible(entry({ tier: 5 }), { visible: false }, 4)).toBe(false);
    expect(isVisible(entry({ tier: 3 }), { visible: true }, 4)).toBe(true);
    expect(isVisible(entry({ source: 'lichess-tv', tier: undefined }), undefined, 4)).toBe(true);
  });
});

describe('defaultCategory', () => {
  it('guesses from source, name and tier', () => {
    expect(defaultCategory(entry({ source: 'lichess-tv' }))).toBe('online');
    expect(defaultCategory(entry({ name: 'FIDE World Junior Chess Championship 2026' }))).toBe(
      'youth',
    );
    expect(defaultCategory(entry({ name: 'Campeonato de España por Equipos de Club' }))).toBe(
      'team',
    );
    expect(defaultCategory(entry({ name: 'London Chess Classic 2026', tier: 5 }))).toBe('elite');
    expect(defaultCategory(entry({ name: '2026 US Masters', tier: 4 }))).toBe('open');
  });
});
