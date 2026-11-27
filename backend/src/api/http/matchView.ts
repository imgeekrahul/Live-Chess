import {
  DOCS,
  defaultCategory,
  isVisible,
  type CatalogEntry,
  type EventRound,
  type GameState,
  type MatchSettings,
  type MatchSummary,
  type RoundInfo,
} from '@chess/shared';
import type { Store } from '../../store/index.ts';

/**
 * Builds the match list (KB 16 screen 1) and admin rows from the worker's store docs:
 * catalog (per source), admin settings, round info and game states. Pure helpers are
 * exported for tests; `loadMatchData` does the store reads.
 */

export type SettingsMap = Record<string, MatchSettings>;

export interface MatchData {
  entries: CatalogEntry[];
  settings: SettingsMap;
}

export async function loadMatchData(store: Store): Promise<MatchData> {
  const [bcast, tv, settings] = await Promise.all([
    store.getDoc<CatalogEntry[]>(DOCS.catalog('lichess-broadcast')),
    store.getDoc<CatalogEntry[]>(DOCS.catalog('lichess-tv')),
    store.getDoc<SettingsMap>(DOCS.settings),
  ]);
  return { entries: [...(bcast ?? []), ...(tv ?? [])], settings: settings ?? {} };
}

/** "Svane, Rasmus" → "Svane". */
const surname = (name: string) => name.split(',')[0]!.trim();

export function topPlayers(games: readonly GameState[], max = 3): string[] {
  const seen = new Set<string>();
  return games
    .flatMap((g) => [g.white, g.black])
    .filter((p) => p.rating !== undefined && !seen.has(p.id) && seen.add(p.id))
    .sort((a, b) => b.rating! - a.rating!)
    .slice(0, max)
    .map((p) => `${surname(p.name)} ${p.rating}`);
}

export function metaLine(entry: CatalogEntry): string {
  const { format, location, timeControl } = entry.info;
  return [format, location, timeControl].filter(Boolean).join(' · ');
}

/** Visible boards of a round (admin can hide some, D-86). */
export function visibleBoards(round: RoundInfo, settings: MatchSettings | undefined) {
  const hidden = new Set(settings?.hiddenBoards ?? []);
  return round.boards.filter((b) => !hidden.has(b.board));
}

export function summarize(
  entry: CatalogEntry,
  settings: MatchSettings | undefined,
  round: RoundInfo | null,
  games: readonly GameState[],
  rounds: readonly EventRound[] | null,
): MatchSummary {
  const idx = rounds?.findIndex((r) => r.id === entry.round.id) ?? -1;
  const live = games.filter((g) => g.status === 'live').length;
  return {
    id: entry.id,
    name: settings?.displayName || entry.name,
    category: settings?.category ?? defaultCategory(entry),
    featured: settings?.featured === true,
    status: entry.round.ongoing ? 'live' : 'upcoming',
    round: {
      id: entry.round.id,
      name: entry.round.name,
      ...(idx >= 0 && { number: idx + 1, total: rounds!.length }),
      ...(entry.round.startsAt !== undefined && { startsAt: entry.round.startsAt }),
    },
    meta: metaLine(entry),
    topPlayers: topPlayers(games),
    boards: round ? visibleBoards(round, settings).length : null,
    liveBoards: round ? live : null,
    ...(entry.sourceUrl && { sourceUrl: entry.sourceUrl }),
  };
}

/** Featured first, then admin order, then live before upcoming, then tier (stable). */
export function sortMatches<T extends { entry: CatalogEntry; settings?: MatchSettings }>(
  rows: T[],
): T[] {
  const key = (r: T) => [
    r.settings?.featured ? 0 : 1,
    r.settings?.order ?? 1000,
    r.entry.round.ongoing ? 0 : 1,
    -(r.entry.tier ?? (r.entry.source === 'lichess-tv' ? 3.5 : 0)),
  ];
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
    return 0;
  });
}

/** Summary for one entry, reading its round, games and rounds list from the store. */
export async function loadSummary(
  store: Store,
  entry: CatalogEntry,
  settings: MatchSettings | undefined,
): Promise<MatchSummary> {
  const [round, event] = await Promise.all([
    store.getRound(entry.round.id),
    store.getDoc<{ rounds: EventRound[] }>(DOCS.event(entry.id)),
  ]);
  const ids = round ? visibleBoards(round, settings).map((b) => b.gameId) : [];
  const games = (await store.getGames(ids)).filter((g) => g !== null);
  return summarize(entry, settings, round, games, event?.rounds ?? null);
}

/** Upcoming rounds are listed only when they start within this window (KB 16 "Starting soon"). */
export const UPCOMING_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isCurrent(entry: CatalogEntry, now: number): boolean {
  if (entry.round.ongoing) return true;
  const at = entry.round.startsAt;
  return at !== undefined && at - now <= UPCOMING_WINDOW_MS && now - at <= 6 * 60 * 60 * 1000;
}

/** What viewers see: visible (D-88) and live or starting soon. */
export function visibleEntries(data: MatchData, minTier: number, now = Date.now()) {
  return sortMatches(
    data.entries
      .map((entry) => ({ entry, settings: data.settings[entry.id] }))
      .filter((r) => isVisible(r.entry, r.settings, minTier) && isCurrent(r.entry, now)),
  );
}
