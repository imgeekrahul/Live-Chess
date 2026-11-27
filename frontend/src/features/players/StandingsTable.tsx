import type { Standing } from '@chess/shared';
import { useState } from 'react';
import { formatScore } from '../matches/matchList.ts';

const PREVIEW = 15;

/**
 * Screen 3 standings (KB 16). Long Swiss tables show the top 15 plus the highlighted players,
 * with a button for the rest.
 */
export function StandingsTable({
  players,
  highlight,
  note,
}: {
  players: readonly Standing[];
  highlight: ReadonlySet<number>;
  note?: string;
}) {
  const [all, setAll] = useState(false);
  const rows =
    all || players.length <= PREVIEW + 5
      ? players
      : players.filter((p, i) => i < PREVIEW || highlight.has(p.rank));

  return (
    <section
      aria-labelledby="standings-h"
      className="rounded-[14px] border border-border bg-surface px-4 py-5 sm:px-6"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="standings-h" className="font-display text-[22px] font-semibold">
          Standings
        </h2>
        {note && <span className="text-[13px] text-muted">{note}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="eyebrow text-left text-xs text-muted">
              <th scope="col" className="w-12 px-2 py-2.5 font-semibold">
                #
              </th>
              <th scope="col" className="px-2 py-2.5 font-semibold">
                Player
              </th>
              <th scope="col" className="px-2 py-2.5 font-semibold">
                Fed
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                Rating
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                Played
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                Points
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const gap = i > 0 && p.rank - rows[i - 1]!.rank > 1;
              return (
                <tr
                  key={`${p.rank}-${p.name}`}
                  className={`border-t border-border ${highlight.has(p.rank) ? 'bg-accent-tint' : ''} ${gap ? 'border-t-2 border-dashed' : ''}`}
                  aria-current={highlight.has(p.rank) ? 'true' : undefined}
                >
                  <td className="px-2 py-2.5 font-semibold tabular-nums">{p.rank}</td>
                  <td className="px-2 py-2.5">
                    {p.title && <span className="font-bold text-accent">{p.title} </span>}
                    <span className="font-medium">{p.name}</span>
                  </td>
                  <td className="px-2 py-2.5 text-muted">{p.fed ?? ''}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{p.rating ?? ''}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{p.played}</td>
                  <td className="px-2 py-2.5 text-right font-bold tabular-nums">
                    {formatScore(p.score)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length < players.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 min-h-11 rounded-[10px] border border-border px-4 text-sm font-medium hover:border-accent"
        >
          Show all {players.length} players
        </button>
      )}
    </section>
  );
}
