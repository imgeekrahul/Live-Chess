import {
  displayClockMs,
  formatClock,
  type Clocks,
  type Color,
  type GameStatus,
} from '@chess/shared';
import { useNow } from '../../lib/ticker.ts';

interface ClockProps {
  clocks: Clocks;
  side: Color;
  turn: Color;
  status: GameStatus;
  /** Browsing history: show the stored time, never count down. */
  frozen?: boolean;
  size?: 'sm' | 'lg';
}

/** Under a minute the running clock turns red (KB 16). */
const LOW_TIME_MS = 60_000;

/** One side's clock; only the running clock subscribes to the shared ticker. */
export function Clock({ clocks, side, turn, status, frozen = false, size = 'sm' }: ClockProps) {
  const running = !frozen && status === 'live' && side === turn;
  const now = useNow(running);
  const ms = displayClockMs(clocks, side, turn, running ? 'live' : 'finished', now);
  if (ms === undefined) return null;
  const tone = !running
    ? 'bg-surface-2 text-muted'
    : ms < LOW_TIME_MS
      ? 'bg-live text-white'
      : 'bg-inverse text-on-inverse';
  return (
    <span
      className={`font-mono font-semibold tabular-nums ${
        size === 'lg' ? 'rounded-lg px-3 py-1 text-[22px]' : 'rounded-md px-2 py-0.5 text-sm'
      } ${tone}`}
      aria-label={`${side} clock ${formatClock(ms)}${running ? ', running' : ''}`}
    >
      {formatClock(ms)}
    </span>
  );
}
