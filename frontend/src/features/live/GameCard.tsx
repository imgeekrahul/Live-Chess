import type { GameSummary } from '@chess/shared';
import { memo } from 'react';
import { Link } from 'react-router';
import { turnFromFen } from '../../lib/chess.ts';
import { MiniBoard } from '../board/MiniBoard.tsx';
import { Clock } from '../game/Clock.tsx';
import { PlayerName } from '../game/PlayerName.tsx';
import { StatusBadge } from '../game/StatusBadge.tsx';

/** Home-grid card: label + status, black on top, board, white below; opens the game page. */
export const GameCard = memo(function GameCard({
  game,
  label = game.label,
}: {
  game: GameSummary;
  /** Overrides the summary's label (e.g. "Board 4" on a round page). */
  label?: string;
}) {
  const turn = turnFromFen(game.fen);
  const bar = (side: 'white' | 'black') => (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <PlayerName player={game[side]} />
      <Clock clocks={game.clocks} side={side} turn={turn} status={game.status} />
    </div>
  );
  return (
    <Link
      to={`/game/${encodeURIComponent(game.gameId)}`}
      className="block rounded-lg border border-border bg-surface p-3 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={`${game.white.name} vs ${game.black.name}${label ? `, ${label}` : ''}`}
    >
      <div className="flex items-center justify-between gap-2 pb-1">
        <span className="truncate text-xs text-muted">{label}</span>
        <StatusBadge status={game.status} result={game.result} />
      </div>
      {bar('black')}
      <MiniBoard fen={game.fen} lastMove={game.lastMove} />
      {bar('white')}
    </Link>
  );
});

/** Same shape as GameCard so the grid doesn't shift when data arrives. */
export function GameCardSkeleton() {
  return (
    <div className="rounded-lg border border-border bg-surface p-3" aria-hidden>
      <div className="h-4 w-1/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
      <div className="my-2 h-5 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
      <div className="aspect-square w-full animate-pulse rounded-sm bg-border/60 motion-reduce:animate-none" />
      <div className="my-2 h-5 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
    </div>
  );
}
