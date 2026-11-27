import type { AdminMatch, MatchCategory, MatchSettings, MatchSettingsPatch } from '@chess/shared';

/** Pure helpers for the admin screens (KB 16 A1/A2). */

export type AdminFilter = 'all' | 'shown' | 'hidden';

export function filterAdmin(
  rows: readonly AdminMatch[],
  filter: AdminFilter,
  query: string,
): AdminMatch[] {
  const q = query.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (filter === 'all' || (filter === 'shown' ? r.visible : !r.visible)) &&
      (!q ||
        r.entry.name.toLowerCase().includes(q) ||
        (r.settings.displayName ?? '').toLowerCase().includes(q)),
  );
}

export function adminCounts(rows: readonly AdminMatch[]) {
  const shown = rows.filter((r) => r.visible).length;
  const featured = rows.find((r) => r.settings.featured);
  return {
    shown,
    hidden: rows.length - shown,
    featuredName: featured ? (featured.settings.displayName ?? featured.entry.name) : null,
  };
}

export function tierLabel(row: AdminMatch): string {
  if (row.entry.source === 'lichess-tv') return 'Online';
  const t = row.entry.tier;
  return t === 5 ? 'Elite (5)' : t === 4 ? 'High (4)' : t !== undefined ? `Standard (${t})` : '—';
}

export function statusLabel(row: AdminMatch, now = Date.now()): string {
  if (row.entry.round.ongoing) return 'Live';
  const at = row.entry.round.startsAt;
  if (at === undefined) return 'Between rounds';
  const h = Math.round((at - now) / 3_600_000);
  if (h <= 0) return 'Starting';
  return h < 48 ? `Starts in ${h} h` : `Starts in ${Math.round(h / 24)} days`;
}

/** The A2 form's state. */
export interface MatchForm {
  visible: boolean;
  displayName: string;
  category: MatchCategory;
  order: string;
  hiddenBoards: number[];
  featuredBoard: number | null;
}

export function formFrom(row: AdminMatch): MatchForm {
  return {
    visible: row.visible,
    displayName: row.settings.displayName ?? '',
    category: row.category,
    order: row.settings.order !== undefined ? String(row.settings.order) : '',
    hiddenBoards: row.settings.hiddenBoards ?? [],
    featuredBoard: row.settings.featuredBoard ?? null,
  };
}

/** Only what changed, so saving doesn't pin defaults (e.g. category) that should stay automatic. */
export function diffForm(row: AdminMatch, form: MatchForm): MatchSettingsPatch {
  const s: MatchSettings = row.settings;
  const patch: MatchSettingsPatch = {};
  if (form.visible !== row.visible) patch.visible = form.visible;
  const typed = form.displayName.trim();
  // Empty or the Lichess name itself means "use the Lichess name" (nothing stored).
  const name = typed === '' || typed === row.entry.name ? undefined : typed;
  if (name !== s.displayName) patch.displayName = name ?? null;
  if (form.category !== row.category) patch.category = form.category;
  const order = form.order.trim() === '' ? null : Number(form.order);
  if ((order ?? undefined) !== s.order) patch.order = order;
  const hidden = [...form.hiddenBoards].sort((a, b) => a - b);
  if (hidden.join() !== [...(s.hiddenBoards ?? [])].sort((a, b) => a - b).join())
    patch.hiddenBoards = hidden;
  if ((form.featuredBoard ?? undefined) !== s.featuredBoard)
    patch.featuredBoard = form.featuredBoard;
  return patch;
}

/** Position must be a whole number 1–999 or empty. */
export function orderError(value: string): string | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 999
    ? null
    : 'Use a whole number from 1 to 999, or leave empty.';
}
