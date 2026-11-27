import { Link } from 'react-router';
import { GameCard, GameCardSkeleton } from '../features/live/GameCard.tsx';
import { useLiveFeatured } from '../features/live/useLiveFeatured.ts';

const GRID = 'mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

export function HomePage() {
  const { data, isPending, refetch } = useLiveFeatured();

  return (
    <section aria-labelledby="live-heading">
      <h1 id="live-heading" className="text-lg font-semibold">
        Live now
      </h1>

      {isPending ? (
        <div className={GRID} aria-busy="true" aria-label="Loading live games">
          {Array.from({ length: 4 }, (_, i) => (
            <GameCardSkeleton key={i} />
          ))}
        </div>
      ) : !data ? (
        <div className="mt-4 rounded-lg border border-dashed border-border p-8 text-center text-muted">
          <p>Couldn’t load live games.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 rounded-md border border-border px-3 py-1.5 text-sm text-text hover:border-accent"
          >
            Try again
          </button>
        </div>
      ) : data.featured.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-border p-8 text-center text-muted">
          No live games right now.
        </p>
      ) : (
        <ul className={GRID}>
          {data.featured.map((game) => (
            <li key={game.gameId}>
              <GameCard game={game} />
              {game.roundId && (
                <Link
                  to={`/round/${encodeURIComponent(game.roundId)}`}
                  className="mt-1 block text-right text-xs text-accent hover:underline"
                >
                  All boards of this round →
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
