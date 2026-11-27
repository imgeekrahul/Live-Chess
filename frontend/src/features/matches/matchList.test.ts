import type { MatchSummary } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import {
  displayName,
  filtersFor,
  findStanding,
  formatScore,
  initials,
  ordinal,
  roundLabel,
  sections,
  startsLabel,
  summaryLine,
} from './matchList.ts';

const m = (id: string, over: Partial<MatchSummary> = {}): MatchSummary => ({
  id,
  name: id,
  category: 'open',
  featured: false,
  status: 'live',
  round: { id: `r-${id}`, name: 'Round 2' },
  meta: '',
  topPlayers: [],
  boards: 10,
  liveBoards: 4,
  ...over,
});

describe('match list helpers', () => {
  it('builds filters and sections', () => {
    const list = [
      m('a', { category: 'elite' }),
      m('b', { category: 'team' }),
      m('tv', { category: 'online' }),
      m('late', { status: 'upcoming', round: { id: 'x', name: 'R1', startsAt: 20 } }),
      m('early', { status: 'upcoming', round: { id: 'y', name: 'R1', startsAt: 10 } }),
    ];
    expect(filtersFor(list)).toEqual(['all', 'elite', 'open', 'team']);
    const s = sections(list, 'all');
    expect(s.tournaments.map((x) => x.id)).toEqual(['a', 'b']);
    expect(s.online.map((x) => x.id)).toEqual(['tv']);
    expect(s.soon.map((x) => x.id)).toEqual(['early', 'late']);
    expect(sections(list, 'team').tournaments.map((x) => x.id)).toEqual(['b']);
    expect(summaryLine(list)).toBe('2 tournaments · 8 boards live');
  });

  it('labels rounds', () => {
    expect(roundLabel({ id: 'r', name: 'Round 2', number: 2, total: 9 })).toBe('Round 2 of 9');
    expect(roundLabel({ id: 'r', name: 'Semifinals | Game 1', number: 1, total: 3 })).toBe(
      'Semifinals | Game 1',
    );
    expect(roundLabel({ id: 'r', name: 'Round 2' })).toBe('Round 2');
  });

  it('labels start times relative to today', () => {
    const now = new Date(2026, 10, 27, 10, 0).getTime();
    expect(startsLabel(new Date(2026, 10, 27, 15, 0).getTime(), now, 'en-GB')).toEqual({
      when: '15:00',
      day: 'Today',
    });
    expect(startsLabel(new Date(2026, 10, 28, 9, 30).getTime(), now, 'en-GB').day).toBe('Tomorrow');
    expect(startsLabel(undefined, now).when).toBe('Soon');
  });

  it('finds players in standings and formats them', () => {
    const st = [
      { rank: 1, name: 'Yip, Carissa', fideId: 2090732, played: 2, score: 2 },
      { rank: 2, name: 'No Id', played: 2, score: 1.5 },
    ];
    expect(findStanding(st, { id: 'x', name: 'Other', fideId: 2090732 })?.rank).toBe(1);
    expect(findStanding(st, { id: 'x', name: 'No Id' })?.rank).toBe(2);
    expect(findStanding(undefined, { id: 'x', name: 'No Id' })).toBeUndefined();
    expect([formatScore(2), formatScore(1.5), formatScore(0.5), formatScore(0)]).toEqual([
      '2',
      '1½',
      '½',
      '0',
    ]);
    expect([ordinal(1), ordinal(2), ordinal(3), ordinal(11), ordinal(22), ordinal(104)]).toEqual([
      '1st',
      '2nd',
      '3rd',
      '11th',
      '22nd',
      '104th',
    ]);
    expect(initials('Svane, Rasmus')).toBe('RS');
    expect(initials('kuhmft')).toBe('K');
    expect(displayName('Svane, Rasmus')).toBe('Rasmus Svane');
    expect(displayName('kuhmft')).toBe('kuhmft');
  });
});
