import type { MatchSummary } from '@chess/shared';
import { ChevronRight, Tv } from 'lucide-react';
import { Link } from 'react-router';
import { LiveBadge } from '../../components/LiveBadge.tsx';
import { CATEGORY_LABEL, roundLabel } from './matchList.ts';

const matchPath = (id: string) => `/match/${encodeURIComponent(id)}`;

/** One tournament row (screen 1): the whole row is the link to its boards. */
export function MatchRow({ match }: { match: MatchSummary }) {
  return (
    <Link
      to={matchPath(match.id)}
      className="flex flex-wrap items-center gap-x-7 gap-y-4 rounded-[14px] border border-border bg-surface px-6 py-5 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="flex min-w-0 flex-[999_1_360px] flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <LiveBadge />
          <span className="text-[13px] font-semibold text-accent">{roundLabel(match.round)}</span>
          <span className="rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-muted">
            {CATEGORY_LABEL[match.category]}
          </span>
          {match.featured && (
            <span className="rounded-full bg-accent-tint px-2 py-0.5 text-xs font-semibold text-accent">
              Featured
            </span>
          )}
        </div>
        <h3 className="font-display text-[21px] leading-tight font-semibold">{match.name}</h3>
        {match.meta && <p className="text-sm text-muted">{match.meta}</p>}
      </div>
      {match.topPlayers.length > 0 && (
        <div className="flex flex-[1_1_220px] flex-col gap-1.5">
          <span className="text-xs text-muted">Top players</span>
          <span className="text-sm font-medium">{match.topPlayers.join(' · ')}</span>
        </div>
      )}
      <div className="flex flex-none items-center gap-5">
        <div className="text-right">
          <div className="font-display text-[26px] leading-none font-bold tabular-nums">
            {match.liveBoards ?? '—'}
          </div>
          <div className="mt-1 text-xs text-muted">
            {match.liveBoards === 1 ? 'board' : 'boards'} live
          </div>
        </div>
        <span className="flex size-10 items-center justify-center rounded-full bg-bg" aria-hidden>
          <ChevronRight size={18} />
        </span>
      </div>
    </Link>
  );
}

/** Lichess TV row ("Online · featured games"). */
export function OnlineRow({ match }: { match: MatchSummary }) {
  return (
    <Link
      to={matchPath(match.id)}
      className="flex flex-wrap items-center gap-x-7 gap-y-4 rounded-[14px] border border-border bg-surface px-6 py-[18px] transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span
        className="flex size-11 items-center justify-center rounded-xl bg-accent-tint text-accent"
        aria-hidden
      >
        <Tv size={22} />
      </span>
      <div className="min-w-0 flex-[999_1_300px]">
        <h3 className="font-display text-[19px] font-semibold">{match.name}</h3>
        <p className="mt-1 text-sm text-muted">
          {match.meta || 'The strongest online games right now'}
        </p>
      </div>
      <div className="text-right">
        <div className="font-display text-[26px] leading-none font-bold tabular-nums">
          {match.liveBoards ?? '—'}
        </div>
        <div className="mt-1 text-xs text-muted">
          {match.liveBoards === 1 ? 'game' : 'games'} live
        </div>
      </div>
    </Link>
  );
}

export function MatchRowSkeleton() {
  return (
    <div
      className="flex items-center gap-6 rounded-[14px] border border-border bg-surface px-6 py-5"
      aria-hidden
    >
      <div className="flex flex-1 flex-col gap-2">
        <div className="h-5 w-40 animate-pulse rounded bg-border motion-reduce:animate-none" />
        <div className="h-6 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-border motion-reduce:animate-none" />
      </div>
      <div className="h-10 w-16 animate-pulse rounded bg-border motion-reduce:animate-none" />
    </div>
  );
}
