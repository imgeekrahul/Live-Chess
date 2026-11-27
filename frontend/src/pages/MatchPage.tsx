import type { GameSummary } from '@chess/shared';
import { ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Breadcrumb } from '../components/Breadcrumb.tsx';
import { BoardCard, BoardCardSkeleton } from '../features/match/BoardCard.tsx';
import { roundLabel } from '../features/matches/matchList.ts';
import { useMatch } from '../features/matches/useMatches.ts';
import { roundCounts } from '../features/round/roundBoards.ts';
import { useLiveRound } from '../features/round/useLiveRound.ts';
import { ApiRequestError } from '../lib/api.ts';
import { APP_NAME } from '../lib/config.ts';

type Size = 'large' | 'compact';

/** Screen 2 (KB 16): every board of a match, with round tabs. */
export function MatchPage() {
  const { matchId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, isPending, error, refetch } = useMatch(matchId);
  const [size, setSize] = useState<Size>('large');
  const tabs = useRef<HTMLDivElement>(null);

  // Long round lists scroll sideways: bring the selected round into view (only the strip).
  useEffect(() => {
    const strip = tabs.current;
    const active = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (strip && active)
      strip.scrollLeft = active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2;
  }, [data, params]);

  if (isPending) return <MatchSkeleton />;
  if (!data) {
    const notFound = error instanceof ApiRequestError && error.status === 404;
    return (
      <Empty
        title={notFound ? 'Match not found' : 'Couldn’t load this match'}
        body={
          notFound
            ? 'It may have finished, or it isn’t shown on the site right now.'
            : 'Check your connection and try again.'
        }
        onRetry={notFound ? undefined : () => void refetch()}
      />
    );
  }

  const { match, rounds, currentRoundId } = data;
  const roundId = params.get('round') ?? currentRoundId;
  const selectRound = (id: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id === currentRoundId) next.delete('round');
        else next.set('round', id);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  return (
    <div className="flex flex-col gap-7">
      <title>{`${match.name} · ${APP_NAME}`}</title>
      <Breadcrumb items={[{ label: 'Live matches', to: '/' }, { label: match.name }]} />

      <section className="flex flex-wrap items-end gap-x-8 gap-y-5">
        <div className="min-w-0 flex-[999_1_480px]">
          <h1 className="font-display text-[28px] leading-tight font-bold sm:text-4xl">
            {match.name}
          </h1>
          {match.meta && <p className="mt-2.5 text-muted">{match.meta}</p>}
        </div>
        {match.sourceUrl && (
          <a
            href={match.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-text hover:underline"
          >
            {match.id === 'lichess-tv' ? 'Lichess TV' : 'Broadcast on lichess.org'}{' '}
            <ExternalLink size={12} aria-hidden />
          </a>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        {rounds.length > 1 ? (
          <div
            ref={tabs}
            role="tablist"
            aria-label="Rounds"
            className="relative flex max-w-full gap-1 overflow-x-auto"
          >
            {rounds.map((r) => {
              const active = r.id === roundId;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectRound(r.id)}
                  className={`min-h-10 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap ${
                    active ? 'bg-inverse text-on-inverse' : 'text-muted hover:text-text'
                  }`}
                >
                  {r.name}
                  {r.status === 'live' && ' · Live'}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-sm font-semibold text-muted">{roundLabel(match.round)}</span>
        )}
        <div
          role="group"
          aria-label="Board size"
          className="flex gap-1 rounded-[10px] border border-border bg-surface p-1"
        >
          {(['large', 'compact'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={size === s}
              onClick={() => setSize(s)}
              className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold capitalize ${
                size === s ? 'bg-inverse text-on-inverse' : 'text-muted hover:text-text'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <RoundBoards key={roundId} roundId={roundId} size={size} />
    </div>
  );
}

function RoundBoards({ roundId, size }: { roundId: string; size: Size }) {
  const { data, isPending, error } = useLiveRound(roundId);
  const grid = `grid gap-4 ${
    size === 'large'
      ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]'
      : 'grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))]'
  }`;

  if (isPending) {
    return (
      <div className={grid} aria-busy="true" aria-label="Loading boards">
        {Array.from({ length: 6 }, (_, i) => (
          <BoardCardSkeleton key={i} />
        ))}
      </div>
    );
  }
  if (!data) {
    const missing = error instanceof ApiRequestError && error.status === 404;
    return (
      <p className="rounded-[14px] border border-dashed border-border p-8 text-center text-muted">
        {missing
          ? 'Boards for this round aren’t available. Only the round being played is followed live.'
          : 'Couldn’t load the boards.'}
      </p>
    );
  }

  const counts = roundCounts(data.games);
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Stat value={data.games.length} label="boards" />
        <Stat value={counts.live} label="live" live />
        <Stat value={counts.finished} label="finished" />
      </div>
      {data.games.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-border p-8 text-center text-muted">
          No boards yet — games appear here as soon as the round starts.
        </p>
      ) : (
        <ul className={grid}>
          {data.games.map((g: GameSummary) => (
            <li key={g.gameId}>
              <BoardCard game={g} label={g.board ? `Board ${g.board}` : undefined} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Stat({ value, label, live = false }: { value: number; label: string; live?: boolean }) {
  return (
    <div className="min-w-24 rounded-xl border border-border bg-surface px-4 py-3">
      <div
        className={`font-display text-2xl font-bold tabular-nums ${live && value > 0 ? 'text-live-text' : ''}`}
      >
        {value}
      </div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

function MatchSkeleton() {
  return (
    <div className="flex flex-col gap-7" aria-busy="true" aria-label="Loading match">
      <div className="h-4 w-48 animate-pulse rounded bg-border motion-reduce:animate-none" />
      <div className="h-9 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <BoardCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export function Empty({
  title,
  body,
  onRetry,
}: {
  title: string;
  body: string;
  onRetry?: (() => void) | undefined;
}) {
  return (
    <div className="mx-auto max-w-md rounded-[14px] border border-dashed border-border p-8 text-center">
      <h1 className="font-display text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{body}</p>
      <div className="mt-4 flex justify-center gap-4 text-sm">
        {onRetry && (
          <button type="button" onClick={onRetry} className="text-accent underline">
            Try again
          </button>
        )}
        <Link to="/" className="text-accent underline">
          Back to live matches
        </Link>
      </div>
    </div>
  );
}
