import { useState } from 'react';
import {
  CATEGORY_LABEL,
  filtersFor,
  sections,
  startsLabel,
  summaryLine,
  type Filter,
} from '../features/matches/matchList.ts';
import { MatchRow, MatchRowSkeleton, OnlineRow } from '../features/matches/MatchRow.tsx';
import { useMatches } from '../features/matches/useMatches.ts';
import { APP_NAME } from '../lib/config.ts';

/** Screen 1 (KB 16): the list of live matches, no boards. */
export function MatchesPage() {
  const { data, isPending, refetch } = useMatches();
  const [filter, setFilter] = useState<Filter>('all');
  const matches = data?.matches ?? [];
  const s = sections(matches, filter);
  const filters = filtersFor(matches);

  return (
    <div className="flex flex-col gap-10">
      <title>{`Live chess now · ${APP_NAME}`}</title>
      <section className="flex flex-wrap items-end gap-6">
        <div className="min-w-0 flex-[1_1_420px]">
          <p className="eyebrow mb-2 inline-flex items-center gap-2 text-live-text">
            <span className="size-2 rounded-full bg-live" aria-hidden />
            Live now
          </p>
          <h1 className="font-display text-[32px] leading-[1.1] font-bold sm:text-[40px]">
            Matches being played right now
          </h1>
          <p className="mt-2.5 text-base text-muted">
            {isPending ? 'Loading…' : summaryLine(matches)}
          </p>
        </div>
        {filters.length > 2 && (
          <div role="group" aria-label="Filter matches" className="flex flex-wrap gap-2">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${
                  filter === f
                    ? 'border-inverse bg-inverse text-on-inverse'
                    : 'border-border bg-surface hover:border-accent'
                }`}
              >
                {f === 'all' ? 'All' : CATEGORY_LABEL[f]}
              </button>
            ))}
          </div>
        )}
      </section>

      {isPending ? (
        <ul className="flex flex-col gap-3" aria-busy="true" aria-label="Loading matches">
          {[0, 1, 2].map((i) => (
            <li key={i}>
              <MatchRowSkeleton />
            </li>
          ))}
        </ul>
      ) : !data ? (
        <div className="rounded-[14px] border border-dashed border-border p-8 text-center text-muted">
          <p>Couldn’t load live matches.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 min-h-11 rounded-[10px] border border-border bg-surface px-4 text-sm font-medium text-text hover:border-accent"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <section aria-labelledby="tournaments-h" className="flex flex-col gap-3">
            <h2 id="tournaments-h" className="eyebrow text-muted">
              Tournaments
            </h2>
            {s.tournaments.length === 0 ? (
              <p className="rounded-[14px] border border-dashed border-border p-8 text-center text-muted">
                No tournament is being played right now
                {filter === 'all' ? '' : ` in ${CATEGORY_LABEL[filter]}`}.
                {s.soon.length > 0 && ' See what starts soon below.'}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {s.tournaments.map((m) => (
                  <li key={m.id}>
                    <MatchRow match={m} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {s.online.length > 0 && (
            <section aria-labelledby="online-h" className="flex flex-col gap-3">
              <h2 id="online-h" className="eyebrow text-muted">
                Online · featured games
              </h2>
              {s.online.map((m) => (
                <OnlineRow key={m.id} match={m} />
              ))}
            </section>
          )}

          {s.soon.length > 0 && (
            <section aria-labelledby="soon-h" className="flex flex-col gap-3">
              <h2 id="soon-h" className="eyebrow text-muted">
                Starting soon
              </h2>
              <ul className="rounded-[14px] border border-border bg-surface">
                {s.soon.map((m, i) => {
                  const { when, day } = startsLabel(m.round.startsAt);
                  return (
                    <li
                      key={m.id}
                      className={`flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 ${i > 0 ? 'border-t border-border' : ''}`}
                    >
                      <div className="w-[120px] flex-none">
                        <div className="font-semibold tabular-nums">{when}</div>
                        <div className="text-[13px] text-muted">{day}</div>
                      </div>
                      <div className="min-w-0 flex-[999_1_300px]">
                        <div className="font-semibold">{m.name}</div>
                        <div className="text-sm text-muted">{m.round.name}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
