import type { Clocks, Color, GameState } from '@chess/shared';
import { Clock } from './Clock.tsx';
import { PlayerName } from './PlayerName.tsx';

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
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`size-3 shrink-0 rounded-full border border-border ${side === 'white' ? 'bg-white' : 'bg-neutral-900'}`}
          aria-label={side}
        />
        <PlayerName player={game[side]} />
        {score && <span className="font-semibold tabular-nums">{score}</span>}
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
