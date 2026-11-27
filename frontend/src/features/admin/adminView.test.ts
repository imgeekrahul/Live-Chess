import type { AdminMatch } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import {
  adminCounts,
  diffForm,
  filterAdmin,
  formFrom,
  orderError,
  statusLabel,
  tierLabel,
} from './adminView.ts';

const row = (id: string, over: Partial<AdminMatch> = {}): AdminMatch => ({
  entry: {
    id,
    source: 'lichess-broadcast',
    name: `Event ${id}`,
    tier: 4,
    info: {},
    round: { id: `r-${id}`, name: 'Round 1', ongoing: true },
    updatedAt: '2026-11-27T12:00:00.000Z',
  },
  settings: {},
  visible: true,
  category: 'open',
  streaming: true,
  boards: 10,
  ...over,
});

describe('admin view helpers', () => {
  it('filters by visibility and search, and counts', () => {
    const rows = [
      row('a'),
      row('b', { visible: false }),
      row('c', { settings: { featured: true, displayName: 'Cee' } }),
    ];
    expect(filterAdmin(rows, 'hidden', '').map((r) => r.entry.id)).toEqual(['b']);
    expect(filterAdmin(rows, 'all', 'cee').map((r) => r.entry.id)).toEqual(['c']);
    expect(filterAdmin(rows, 'shown', 'event a').map((r) => r.entry.id)).toEqual(['a']);
    expect(adminCounts(rows)).toEqual({ shown: 2, hidden: 1, featuredName: 'Cee' });
  });

  it('labels tiers and status', () => {
    const now = Date.parse('2026-11-27T12:00:00Z');
    expect(tierLabel(row('a', { entry: { ...row('a').entry, tier: 5 } }))).toBe('Elite (5)');
    expect(tierLabel(row('tv', { entry: { ...row('tv').entry, source: 'lichess-tv' } }))).toBe(
      'Online',
    );
    expect(statusLabel(row('a'), now)).toBe('Live');
    const soon = row('s', {
      entry: {
        ...row('s').entry,
        round: { id: 'r', name: 'R', ongoing: false, startsAt: now + 5 * 3600_000 },
      },
    });
    expect(statusLabel(soon, now)).toBe('Starts in 5 h');
  });

  it('sends only the fields that changed', () => {
    const r = row('a', { settings: { order: 2 }, category: 'open' });
    const form = formFrom(r);
    expect(diffForm(r, form)).toEqual({});
    expect(
      diffForm(r, {
        ...form,
        displayName: 'New name',
        order: '',
        hiddenBoards: [3, 1],
        featuredBoard: 2,
      }),
    ).toEqual({
      displayName: 'New name',
      order: null,
      hiddenBoards: [1, 3],
      featuredBoard: 2,
    });
    expect(diffForm(r, { ...form, displayName: 'Event a' })).toEqual({});
    expect(diffForm(r, { ...form, visible: false, category: 'elite' })).toEqual({
      visible: false,
      category: 'elite',
    });
  });

  it('validates the position field', () => {
    expect(orderError('')).toBeNull();
    expect(orderError('3')).toBeNull();
    expect(orderError('0')).not.toBeNull();
    expect(orderError('1.5')).not.toBeNull();
  });
});
