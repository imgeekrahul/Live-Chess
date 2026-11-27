import type { GameSource } from '@chess/shared';
import { ExternalLink } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Board } from '../features/board/Board.tsx';
import { EnginePanel } from '../features/engine/EnginePanel.tsx';
import { EvalBar } from '../features/engine/EvalBar.tsx';
import { GameControls, LivePill } from '../features/game/GameControls.tsx';
import { useGameStore } from '../features/game/gameStore.ts';
import { clocksAt, describeResult, fenAt } from '../features/game/liveGame.ts';
import { MoveList } from '../features/game/MoveList.tsx';
import { PlayerBar } from '../features/game/PlayerBar.tsx';
import { StatusBadge } from '../features/game/StatusBadge.tsx';
import { useGameKeyboard } from '../features/game/useGameKeyboard.ts';
import { useLiveGame } from '../features/game/useLiveGame.ts';
import { useMoveSound } from '../features/game/useMoveSound.ts';
import { usePlyParam } from '../features/game/usePlyParam.ts';
import { ApiRequestError } from '../lib/api.ts';
import { turnFromFen } from '../lib/chess.ts';
import { APP_NAME } from '../lib/config.ts';
import { useSettings } from '../lib/settings.ts';
import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion.ts';

// Engine client + chess.js load only when the eval is switched on (KB 09).
const EngineRunner = lazy(() => import('../features/engine/EngineRunner.tsx'));

const SOURCE_LABEL: Record<GameSource, string> = {
  'lichess-tv': 'Lichess TV',
  'lichess-broadcast': 'Lichess broadcast',
  'pgn-poll': 'Live PGN',
  replay: 'Replay (fixture)',
};

/**
 * Board column: full width on phones, capped so board + bars fit the viewport height. On
 * desktop the grid column is `auto`, so it needs an explicit width.
 */
const BOARD_COLUMN =
  'mx-auto w-full max-w-[calc(100dvh-15rem)] lg:mx-0 lg:w-[clamp(20rem,calc(100dvh-15rem),44rem)]';

export function GamePage() {
  const { gameId = '' } = useParams();
  const { error } = useLiveGame(gameId);
  const game = useGameStore((s) => (s.game?.id === gameId ? s.game : null));
  const viewPly = useGameStore((s) => s.viewPly);
  const orientation = useGameStore((s) => s.orientation);
  const reducedMotion = usePrefersReducedMotion();
  const engineOn = useSettings((s) => s.engine);
  useGameKeyboard();
  usePlyParam(gameId);
  useMoveSound();

  // Animate single steps only; a jump of several plies (or a reload) just redraws.
  const [prevViewPly, setPrevViewPly] = useState(viewPly);
  const [animate, setAnimate] = useState(false);
  if (viewPly !== prevViewPly) {
    setPrevViewPly(viewPly);
    setAnimate(Math.abs(viewPly - prevViewPly) === 1);
  }

  if (!game) {
    if (error)
      return <GameError notFound={error instanceof ApiRequestError && error.status === 404} />;
    return <GameSkeleton />;
  }

  const fen = fenAt(game, viewPly);
  const move = viewPly > 0 ? game.moves[viewPly - 1] : undefined;
  const turn = turnFromFen(fen);
  const { clocks, frozen } = clocksAt(game, viewPly);
  const top = orientation === 'white' ? 'black' : 'white';
  const resultText = describeResult(game);
  const latest = game.moves.at(-1);

  return (
    <div className="grid gap-6 lg:grid-cols-[auto_minmax(16rem,22rem)] lg:justify-center">
      <title>{`${game.white.name} vs ${game.black.name} · ${APP_NAME}`}</title>

      <section className={BOARD_COLUMN} aria-label="Board">
        <PlayerBar game={game} side={top} clocks={clocks} frozen={frozen} turn={turn} />
        <div className="flex gap-1.5">
          {engineOn && <EvalBar orientation={orientation} />}
          <div className="relative min-w-0 flex-1">
            <Board
              fen={fen}
              lastMove={move?.uci}
              check={/[+#]$/.test(move?.san ?? '')}
              orientation={orientation}
              animate={animate && !reducedMotion}
            />
            <LivePill />
          </div>
        </div>
        <PlayerBar game={game} side={orientation} clocks={clocks} frozen={frozen} turn={turn} />
        <GameControls />
      </section>

      <aside className="flex min-w-0 flex-col gap-3 lg:h-[min(calc(100dvh-10rem),48rem)]">
        <div className="flex items-center justify-between gap-2">
          {game.roundId ? (
            <Link
              to={`/round/${encodeURIComponent(game.roundId)}`}
              className="text-sm text-accent hover:underline"
            >
              ← All boards of this round
            </Link>
          ) : (
            <span className="text-sm text-muted">{SOURCE_LABEL[game.source]}</span>
          )}
          <StatusBadge status={game.status} result={game.result} />
        </div>
        <h1 className="text-lg leading-tight font-semibold">
          {game.white.name} <span className="font-normal text-muted">vs</span> {game.black.name}
        </h1>
        {resultText && (
          <p className="rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium">
            {game.result !== '*' && `${game.result} · `}
            {resultText}
          </p>
        )}
        <EnginePanel fen={fen} />
        <MoveList />
        {game.source === 'lichess-tv' && (
          <a
            href={`https://lichess.org/${encodeURIComponent(game.sourceId)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted underline hover:text-text"
          >
            Game data from lichess.org <ExternalLink size={12} aria-hidden />
          </a>
        )}
      </aside>

      {engineOn && (
        <Suspense fallback={null}>
          <EngineRunner fen={fen} />
        </Suspense>
      )}

      {/* Screen readers hear each new move (KB 09 accessibility). */}
      <p className="sr-only" aria-live="polite">
        {latest && game.status === 'live'
          ? `${turnFromFen(latest.fen) === 'white' ? 'Black' : 'White'} plays ${latest.san}`
          : (resultText ?? '')}
      </p>
    </div>
  );
}

function GameSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[auto_minmax(16rem,22rem)] lg:justify-center" aria-busy>
      <div className={BOARD_COLUMN}>
        <div className="my-2 h-8 w-1/2 animate-pulse rounded bg-border motion-reduce:animate-none" />
        <div className="aspect-square w-full animate-pulse rounded-sm bg-border/60 motion-reduce:animate-none" />
        <div className="my-2 h-8 w-1/2 animate-pulse rounded bg-border motion-reduce:animate-none" />
      </div>
      <div className="hidden h-96 animate-pulse rounded-lg bg-border/60 motion-reduce:animate-none lg:block" />
    </div>
  );
}

function GameError({ notFound }: { notFound: boolean }) {
  return (
    <div className="mx-auto max-w-md rounded-lg border border-dashed border-border p-8 text-center">
      <h1 className="font-semibold">{notFound ? 'Game not found' : 'Couldn’t load this game'}</h1>
      <p className="mt-2 text-sm text-muted">
        {notFound
          ? 'It may have finished a while ago — finished games are kept for 24 hours.'
          : 'Check your connection and try again.'}
      </p>
      <Link to="/" className="mt-4 inline-block text-sm text-accent underline">
        Back to live games
      </Link>
    </div>
  );
}
