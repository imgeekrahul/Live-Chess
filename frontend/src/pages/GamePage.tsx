import type { GameState } from '@chess/shared';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useParams } from 'react-router';
import { Breadcrumb, type Crumb } from '../components/Breadcrumb.tsx';
import { LiveBadge } from '../components/LiveBadge.tsx';
import { Board } from '../features/board/Board.tsx';
import { EnginePanel } from '../features/engine/EnginePanel.tsx';
import { EvalBar } from '../features/engine/EvalBar.tsx';
import { GameControls, LivePill } from '../features/game/GameControls.tsx';
import { useGameStore } from '../features/game/gameStore.ts';
import { clocksAt, describeResult, fenAt } from '../features/game/liveGame.ts';
import { MoveList } from '../features/game/MoveList.tsx';
import { PlayerBar } from '../features/game/PlayerBar.tsx';
import { useGameKeyboard } from '../features/game/useGameKeyboard.ts';
import { useLiveGame } from '../features/game/useLiveGame.ts';
import { useMoveSound } from '../features/game/useMoveSound.ts';
import { usePlyParam } from '../features/game/usePlyParam.ts';
import { findStanding } from '../features/matches/matchList.ts';
import { useMatch, useStandings } from '../features/matches/useMatches.ts';
import { PlayerCard } from '../features/players/PlayerCard.tsx';
import { StandingsTable } from '../features/players/StandingsTable.tsx';
import { roundQueryKey } from '../features/round/useLiveRound.ts';
import { api, ApiRequestError } from '../lib/api.ts';
import { turnFromFen } from '../lib/chess.ts';
import { APP_NAME } from '../lib/config.ts';
import { useSettings } from '../lib/settings.ts';
import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion.ts';
import { Empty } from './MatchPage.tsx';

// Engine client + chess.js load only when the eval is switched on (KB 09).
const EngineRunner = lazy(() => import('../features/engine/EngineRunner.tsx'));

type Tab = 'players' | 'moves';

/** Screen 3 (KB 16): board, both players, moves, and the event standings. */
export function GamePage() {
  const { gameId = '' } = useParams();
  const { error } = useLiveGame(gameId);
  const game = useGameStore((s) => (s.game?.id === gameId ? s.game : null));
  const viewPly = useGameStore((s) => s.viewPly);
  const orientation = useGameStore((s) => s.orientation);
  const reducedMotion = usePrefersReducedMotion();
  const engineOn = useSettings((s) => s.engine);
  const [tab, setTab] = useState<Tab>('players');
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
    if (error) {
      const notFound = error instanceof ApiRequestError && error.status === 404;
      return (
        <Empty
          title={notFound ? 'Game not found' : 'Couldn’t load this game'}
          body={
            notFound
              ? 'It may have finished a while ago — finished games are kept for 24 hours.'
              : 'Check your connection and try again.'
          }
        />
      );
    }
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
    <div className="flex flex-col gap-6">
      <title>{`${game.white.name} vs ${game.black.name} · ${APP_NAME}`}</title>
      <GameBreadcrumb game={game} />

      <div className="flex flex-wrap items-start gap-6">
        <section
          aria-label="Board"
          className="flex max-w-[min(100%,640px,calc(100dvh-12rem))] min-w-0 flex-[1_1_560px] flex-col gap-2.5"
        >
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

        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {game.status === 'live' ? (
              <LiveBadge />
            ) : (
              <span className="text-sm font-semibold text-muted">{resultText}</span>
            )}
            {game.status === 'finished' && game.result !== '*' && (
              <span className="font-display text-lg font-bold">
                {game.result === '1/2-1/2' ? '½–½' : game.result}
              </span>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Side panel"
            className="flex gap-1 rounded-xl border border-border bg-surface p-1"
          >
            {(['players', 'moves'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`panel-${t}`}
                onClick={() => setTab(t)}
                className={`min-h-10 flex-1 rounded-lg text-sm font-semibold capitalize ${
                  tab === t ? 'bg-inverse text-on-inverse' : 'text-muted hover:text-text'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {tab === 'players' ? (
            <div
              id="panel-players"
              role="tabpanel"
              aria-labelledby="tab-players"
              className="flex flex-col gap-3"
            >
              <PlayersPanel game={game} />
            </div>
          ) : (
            <div
              id="panel-moves"
              role="tabpanel"
              aria-labelledby="tab-moves"
              className="flex flex-col gap-3"
            >
              <EnginePanel fen={fen} />
              <MoveList />
            </div>
          )}

          {(game.source === 'lichess-tv' || game.source === 'lichess-broadcast') && (
            <a
              href={
                game.source === 'lichess-tv'
                  ? `https://lichess.org/${encodeURIComponent(game.sourceId)}`
                  : 'https://lichess.org/broadcast'
              }
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-muted hover:text-text hover:underline"
            >
              Game data from lichess.org <ExternalLink size={12} aria-hidden />
            </a>
          )}
        </div>
      </div>

      <EventStandings game={game} />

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

/** Board number for the breadcrumb, from the (shared, cached) round query. */
function useBoardNumber(game: GameState): number | undefined {
  const { data } = useQuery({
    queryKey: roundQueryKey(game.roundId ?? ''),
    queryFn: ({ signal }) => api.getRound(game.roundId!, signal),
    enabled: !!game.roundId,
    staleTime: 60_000,
  });
  return data?.games.find((g) => g.gameId === game.id)?.board;
}

function GameBreadcrumb({ game }: { game: GameState }) {
  const { data } = useMatch(game.eventId);
  const board = useBoardNumber(game);
  const items: Crumb[] = [{ label: 'Live matches', to: '/' }];
  if (data && game.eventId) {
    const round = data.rounds.find((r) => r.id === game.roundId);
    const roundQuery =
      game.roundId && game.roundId !== data.currentRoundId
        ? `?round=${encodeURIComponent(game.roundId)}`
        : '';
    items.push({
      label:
        round && data.rounds.length > 1 ? `${data.match.name} · ${round.name}` : data.match.name,
      to: `/match/${encodeURIComponent(game.eventId)}${roundQuery}`,
    });
  }
  items.push({ label: board ? `Board ${board}` : `${game.white.name} vs ${game.black.name}` });
  return <Breadcrumb items={items} />;
}

function PlayersPanel({ game }: { game: GameState }) {
  const { data } = useStandings(game.eventId);
  const online = game.source === 'lichess-tv';
  return (
    <>
      <PlayerCard
        player={game.white}
        side="white"
        standing={findStanding(data?.players, game.white)}
        online={online}
      />
      <PlayerCard
        player={game.black}
        side="black"
        standing={findStanding(data?.players, game.black)}
        online={online}
      />
    </>
  );
}

function EventStandings({ game }: { game: GameState }) {
  const { data } = useStandings(game.eventId);
  if (!data || data.players.length === 0) return null;
  const highlight = new Set(
    [findStanding(data.players, game.white), findStanding(data.players, game.black)]
      .filter((s) => s !== undefined)
      .map((s) => s.rank),
  );
  return (
    <StandingsTable
      players={data.players}
      highlight={highlight}
      note="Both players highlighted · updates every few minutes"
    />
  );
}

function GameSkeleton() {
  return (
    <div className="flex flex-wrap gap-6" aria-busy="true" aria-label="Loading game">
      <div className="flex max-w-[640px] min-w-0 flex-[1_1_560px] flex-col gap-2.5">
        <div className="h-9 w-1/2 animate-pulse rounded bg-border motion-reduce:animate-none" />
        <div className="aspect-square w-full animate-pulse rounded-lg bg-border/60 motion-reduce:animate-none" />
        <div className="h-9 w-1/2 animate-pulse rounded bg-border motion-reduce:animate-none" />
      </div>
      <div className="hidden h-96 flex-[1_1_360px] animate-pulse rounded-[14px] bg-border/60 motion-reduce:animate-none md:block" />
    </div>
  );
}
