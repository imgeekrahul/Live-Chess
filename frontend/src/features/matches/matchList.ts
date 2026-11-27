import type { MatchCategory, MatchSummary, PlayerRef, Standing } from '@chess/shared';

/** Pure helpers for the match screens (KB 16). */

export const CATEGORY_LABEL: Record<MatchCategory, string> = {
  elite: 'Elite',
  open: 'Open',
  team: 'Team',
  youth: 'Youth',
  online: 'Online',
};

export type Filter = 'all' | Exclude<MatchCategory, 'online'>;

/** Filter chips: All plus each tournament category that has a match (fixed order). */
export function filtersFor(matches: readonly MatchSummary[]): Filter[] {
  const present = new Set(matches.map((m) => m.category));
  return ['all', ...(['elite', 'open', 'team', 'youth'] as const).filter((c) => present.has(c))];
}

export interface MatchSections {
  tournaments: MatchSummary[];
  online: MatchSummary[];
  soon: MatchSummary[];
}

/** Live tournaments (filtered), online games (always), and upcoming rounds by start time. */
export function sections(matches: readonly MatchSummary[], filter: Filter): MatchSections {
  const byFilter = (m: MatchSummary) => filter === 'all' || m.category === filter;
  return {
    tournaments: matches.filter(
      (m) => m.status === 'live' && m.category !== 'online' && byFilter(m),
    ),
    online: matches.filter((m) => m.status === 'live' && m.category === 'online'),
    soon: matches
      .filter((m) => m.status === 'upcoming' && byFilter(m))
      .sort((a, b) => (a.round.startsAt ?? Infinity) - (b.round.startsAt ?? Infinity)),
  };
}

/** "Round 2 of 9", or the source's own name when the position is unknown. */
export function roundLabel(round: MatchSummary['round']): string {
  if (round.number && round.total && /^round \d+$/i.test(round.name)) {
    return `Round ${round.number} of ${round.total}`;
  }
  return round.name;
}

/** "4 tournaments · 92 boards live". */
export function summaryLine(matches: readonly MatchSummary[]): string {
  const live = matches.filter((m) => m.status === 'live' && m.category !== 'online');
  const boards = live.reduce((n, m) => n + (m.liveBoards ?? 0), 0);
  const t = `${live.length} tournament${live.length === 1 ? '' : 's'}`;
  return boards > 0 ? `${t} · ${boards} board${boards === 1 ? '' : 's'} live` : t;
}

/** "Today 14:00" / "Sat 28 Nov, 09:30" in the viewer's time zone. */
export function startsLabel(
  ms: number | undefined,
  now = Date.now(),
  locale?: string,
): { when: string; day: string } {
  if (ms === undefined) return { when: 'Soon', day: '' };
  const d = new Date(ms);
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const sameDay = new Date(now).toDateString() === d.toDateString();
  const tomorrow = new Date(now + 86_400_000).toDateString() === d.toDateString();
  const day = sameDay
    ? 'Today'
    : tomorrow
      ? 'Tomorrow'
      : d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  return { when: time, day };
}

/** A game's player in the standings: FIDE id first, else the exact name. */
export function findStanding(
  standings: readonly Standing[] | undefined,
  player: PlayerRef,
): Standing | undefined {
  if (!standings) return undefined;
  return (
    (player.fideId !== undefined ? standings.find((s) => s.fideId === player.fideId) : undefined) ??
    standings.find((s) => s.name === player.name)
  );
}

/** 1.5 → "1½", 0.5 → "½", 2 → "2". */
export function formatScore(score: number): string {
  const whole = Math.floor(score);
  const half = score - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}

/** 1 → "1st", 22 → "22nd". */
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

/** "Svane, Rasmus" → "RS"; "Lichess user" → "LU". */
export function initials(name: string): string {
  const parts = name.includes(',') ? name.split(',').reverse() : name.split(/\s+/);
  return parts
    .map((p) => p.trim()[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** "Svane, Rasmus" → "Rasmus Svane" for headings. */
export function displayName(name: string): string {
  const [last, first] = name.split(',').map((s) => s.trim());
  return first ? `${first} ${last}` : name;
}
