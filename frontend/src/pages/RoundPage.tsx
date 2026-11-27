import { ExternalLink } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { StatusBadge } from '../features/game/StatusBadge.tsx';
import { GameCard, GameCardSkeleton } from '../features/live/GameCard.tsx';
import { roundCounts } from '../features/round/roundBoards.ts';
import { useLiveRound } from '../features/round/useLiveRound.ts';
import { ApiRequestError } from '../lib/api.ts';
import { APP_NAME } from '../lib/config.ts';

const GRID = 'mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

/** Every board of a tournament round, live (Phase 2 milestone, KB 13). */
export function RoundPage() {
  const { roundId = '' } = useParams();
  const { data, isPending, error, refetch } = useLiveRound(roundId);

  if (isPending) {
    return (
      <section aria-busy="true" aria-label="Loading round">
        <div className="h-7 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
        <div className="mt-2 h-5 w-1/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
        <div className={GRID}>
          {Array.from({ length: 8 }, (_, i) => (
            <GameCardSkeleton key={i} />
          ))}
        </div>
      </section>
    );
  }

  if (!data) {
    const notFound = error instanceof ApiRequestError && error.status === 404;
    return (
      <div className="mx-auto max-w-md rounded-lg border border-dashed border-border p-8 text-center">
        <h1 className="font-semibold">
          {notFound ? 'Round not found' : 'Couldn’t load this round'}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {notFound
            ? 'It may have ended a while ago — finished rounds are kept for 24 hours.'
            : 'Check your connection and try again.'}
        </p>
        <div className="mt-4 flex justify-center gap-4 text-sm">
          {!notFound && (
            <button type="button" onClick={() => void refetch()} className="text-accent underline">
              Try again
            </button>
          )}
          <Link to="/" className="text-accent underline">
            Back to live games
          </Link>
        </div>
      </div>
    );
  }

  const { round, games } = data;
  const counts = roundCounts(games);

  return (
    <section aria-labelledby="round-heading">
      <title>{`${round.eventName} · ${round.name} · ${APP_NAME}`}</title>
      <p className="text-sm text-muted">{round.eventName}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 id="round-heading" className="text-xl font-semibold">
          {round.name}
        </h1>
        <StatusBadge status={round.status} result="*" />
        <span className="text-sm text-muted tabular-nums">
          {games.length} boards
          {counts.live > 0 && ` · ${counts.live} live`}
          {counts.finished > 0 && ` · ${counts.finished} finished`}
        </span>
        {round.sourceUrl && (
          <a
            href={round.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex items-center gap-1 text-xs text-muted underline hover:text-text"
          >
            Broadcast on lichess.org <ExternalLink size={12} aria-hidden />
          </a>
        )}
      </div>

      {games.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-border p-8 text-center text-muted">
          No boards yet — games appear here as soon as the round starts.
        </p>
      ) : (
        <ul className={GRID}>
          {games.map((game) => (
            <li key={game.gameId}>
              <GameCard game={game} label={game.board ? `Board ${game.board}` : undefined} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
