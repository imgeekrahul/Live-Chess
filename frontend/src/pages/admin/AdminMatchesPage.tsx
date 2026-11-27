import type { AdminMatch } from '@chess/shared';
import { ExternalLink, Search, Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Switch } from '../../components/Switch.tsx';
import {
  adminCounts,
  filterAdmin,
  statusLabel,
  tierLabel,
  type AdminFilter,
} from '../../features/admin/adminView.ts';
import { useAdminMatches, usePatchMatch } from '../../features/admin/useAdmin.ts';
import { CATEGORY_LABEL } from '../../features/matches/matchList.ts';

const FILTERS: { id: AdminFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'shown', label: 'On site' },
  { id: 'hidden', label: 'Hidden' },
];

/** A1 (KB 16): every match the worker found, with "Show on site" and "Feature". */
export function AdminMatchesPage() {
  const { data, isPending, error } = useAdminMatches();
  const patch = usePatchMatch();
  const [filter, setFilter] = useState<AdminFilter>('all');
  const [query, setQuery] = useState('');

  const rows = data?.matches ?? [];
  const counts = adminCounts(rows);
  const shown = filterAdmin(rows, filter, query);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-[999_1_360px]">
          <h1 className="font-display text-[30px] font-bold">Live matches</h1>
          <p className="mt-1.5 text-muted">
            Everything the worker found. Turn a match on to show it on the site; changes are live
            within a second.
          </p>
        </div>
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-border bg-surface px-4 font-medium hover:border-accent"
        >
          View site <ExternalLink size={16} aria-hidden />
        </a>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        <Tile label="On the site" value={counts.shown} />
        <Tile label="Hidden" value={counts.hidden} />
        <Tile label="Featured on home" value={counts.featuredName ?? 'None'} small />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 flex-[1_1_280px] items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-muted focus-within:border-accent">
          <Search size={16} aria-hidden />
          <span className="sr-only">Search matches</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search matches"
            className="flex-1 bg-transparent text-text outline-none"
          />
        </label>
        <div
          role="group"
          aria-label="Filter"
          className="flex gap-1 rounded-[10px] border border-border bg-surface p-1"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold ${
                filter === f.id ? 'bg-inverse text-on-inverse' : 'text-muted hover:text-text'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {patch.error && (
        <p role="alert" className="rounded-[10px] bg-live-tint px-4 py-3 text-sm text-live-text">
          Couldn’t save: {patch.error.message}
        </p>
      )}

      <div className="overflow-x-auto rounded-[14px] border border-border bg-surface">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead>
            <tr className="eyebrow bg-surface-2 text-left text-xs text-muted">
              <th scope="col" className="px-4 py-3 font-semibold">
                Match
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Source
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Tier
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Boards
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Show on site
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Feature
              </th>
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Settings</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {isPending ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted">
                  Loading…
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted">
                  Couldn’t load matches: {error.message}
                </td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted">
                  {rows.length === 0
                    ? 'The worker hasn’t found any matches yet.'
                    : 'No match fits this filter.'}
                </td>
              </tr>
            ) : (
              shown.map((m) => (
                <Row
                  key={m.entry.id}
                  m={m}
                  onPatch={(p) => patch.mutate({ matchId: m.entry.id, patch: p })}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Row({
  m,
  onPatch,
}: {
  m: AdminMatch;
  onPatch: (p: { visible?: boolean; featured?: boolean }) => void;
}) {
  const name = m.settings.displayName ?? m.entry.name;
  const featured = m.settings.featured === true;
  return (
    <tr className="border-t border-border">
      <td className="px-4 py-3.5">
        <div className="font-semibold">{name}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
          <span
            className={`size-[7px] rounded-full ${m.entry.round.ongoing ? 'bg-live' : 'bg-border'}`}
            aria-hidden
          />
          {statusLabel(m)} · {m.entry.round.name} · {CATEGORY_LABEL[m.category]}
          {m.visible && m.entry.round.ongoing && !m.streaming && ' · waiting for the worker'}
        </div>
      </td>
      <td className="px-4 py-3.5 text-muted">
        {m.entry.source === 'lichess-tv' ? 'Lichess TV' : 'Lichess broadcast'}
      </td>
      <td className="px-4 py-3.5">{tierLabel(m)}</td>
      <td className="px-4 py-3.5 text-right font-semibold tabular-nums">{m.boards ?? '—'}</td>
      <td className="px-4 py-3.5">
        <Switch
          checked={m.visible}
          onChange={(v) => onPatch({ visible: v })}
          label={`Show ${name} on site`}
        />
      </td>
      <td className="px-4 py-3.5">
        <button
          type="button"
          aria-pressed={featured}
          aria-label={`Feature ${name} on the home page`}
          title={featured ? 'Featured on home' : 'Feature on home'}
          onClick={() => onPatch({ featured: !featured })}
          className={`flex size-10 items-center justify-center rounded-lg border border-border bg-surface hover:border-accent ${
            featured ? 'text-star' : 'text-muted'
          }`}
        >
          <Star size={18} fill={featured ? 'currentColor' : 'none'} aria-hidden />
        </button>
      </td>
      <td className="px-4 py-3.5 text-right">
        <Link
          to={`/admin/matches/${encodeURIComponent(m.entry.id)}`}
          className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 font-medium hover:border-accent"
        >
          Settings
        </Link>
      </td>
    </tr>
  );
}

function Tile({
  label,
  value,
  small = false,
}: {
  label: string;
  value: string | number;
  small?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div
        className={`font-display font-bold ${small ? 'mt-1.5 truncate text-lg font-semibold' : 'text-[28px]'}`}
      >
        {value}
      </div>
    </div>
  );
}
