import type { Clocks, Color, GameState } from '@chess/shared';
import { Clock } from './Clock.tsx';

interface PlayerBarProps {
  game: GameState;
  side: Color;
  clocks: Clocks;
  frozen: boolean;
  turn: Color;
}

/** Name, rating and clock for one side, above or below the board. */
export function PlayerBar({ game, side, clocks, frozen, turn }: PlayerBarProps) {
  const score =
    game.status !== 'finished' || game.result === '*'
      ? undefined
      : game.result === '1/2-1/2'
        ? '½'
        : (game.result === '1-0') === (side === 'white')
          ? '1'
          : '0';
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`size-3.5 shrink-0 rounded-full ${side === 'white' ? 'border border-[#c9ced6] bg-white' : 'bg-[#14171c] dark:border dark:border-muted'}`}
          aria-label={side}
        />
        <span className="flex min-w-0 items-baseline gap-2">
          {game[side].title && <span className="font-bold text-accent">{game[side].title}</span>}
          <span className="truncate text-[17px] font-semibold">{game[side].name}</span>
          {game[side].rating !== undefined && (
            <span className="text-muted tabular-nums">{game[side].rating}</span>
          )}
        </span>
        {score && <span className="font-display text-lg font-bold tabular-nums">{score}</span>}
      </div>
      <Clock
        clocks={clocks}
        side={side}
        turn={turn}
        status={game.status}
        frozen={frozen}
        size="lg"
      />
    </div>
  );
}
