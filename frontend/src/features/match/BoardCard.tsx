import type { GameSummary, PlayerRef } from '@chess/shared';
import { memo } from 'react';
import { Link } from 'react-router';
import { LiveBadge } from '../../components/LiveBadge.tsx';
import { turnFromFen } from '../../lib/chess.ts';
import { MiniBoard } from '../board/MiniBoard.tsx';
import { Clock } from '../game/Clock.tsx';

function Bar({
  player,
  game,
  side,
}: {
  player: PlayerRef;
  game: GameSummary;
  side: 'white' | 'black';
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-baseline gap-1.5 text-sm">
        {player.title && <span className="font-bold text-accent">{player.title}</span>}
        <span className="truncate font-semibold">{player.name}</span>
        {player.rating !== undefined && (
          <span className="text-xs text-muted tabular-nums">{player.rating}</span>
        )}
      </span>
      <Clock clocks={game.clocks} side={side} turn={turnFromFen(game.fen)} status={game.status} />
    </div>
  );
}

/** Screen 2 board card: "Board N · LIVE · move N", black on top, board, white below. */
export const BoardCard = memo(function BoardCard({
  game,
  label,
}: {
  game: GameSummary;
  label?: string;
}) {
  const move = Math.max(1, Math.ceil(game.ply / 2));
  const result = game.result === '1/2-1/2' ? '½–½' : game.result;
  return (
    <Link
      to={`/game/${encodeURIComponent(game.gameId)}`}
      className="flex flex-col gap-2.5 rounded-[14px] border border-border bg-surface p-3.5 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={`${label ?? 'Board'}: ${game.white.name} against ${game.black.name}`}
    >
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-semibold text-muted">
          {label ?? (game.board ? `Board ${game.board}` : 'Game')}
        </span>
        {game.status === 'live' ? (
          <LiveBadge size="sm" label={`LIVE · move ${move}`} />
        ) : game.status === 'finished' ? (
          <span className="font-semibold text-muted">Finished {result !== '*' ? result : ''}</span>
        ) : (
          <span className="text-muted">Not started</span>
        )}
      </div>
      <Bar player={game.black} game={game} side="black" />
      <MiniBoard fen={game.fen} lastMove={game.lastMove} />
      <Bar player={game.white} game={game} side="white" />
    </Link>
  );
});

export function BoardCardSkeleton() {
  return (
    <div
      className="flex flex-col gap-2.5 rounded-[14px] border border-border bg-surface p-3.5"
      aria-hidden
    >
      <div className="h-4 w-1/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
      <div className="h-5 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
      <div className="aspect-square w-full animate-pulse rounded-md bg-border/60 motion-reduce:animate-none" />
      <div className="h-5 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none" />
    </div>
  );
}
