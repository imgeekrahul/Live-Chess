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
  className?: string;
}

const LOW_TIME_MS = 10_000;

/** One side's clock; only the running clock subscribes to the shared ticker. */
export function Clock({ clocks, side, turn, status, className = '' }: ClockProps) {
  const running = status === 'live' && side === turn;
  const now = useNow(running);
  const ms = displayClockMs(clocks, side, turn, status, now);
  if (ms === undefined) return null;
  const tone = !running
    ? 'text-muted'
    : ms < LOW_TIME_MS
      ? 'bg-live text-white'
      : 'bg-text text-bg';
  return (
    <span
      className={`rounded px-1.5 font-mono text-sm tabular-nums ${tone} ${className}`}
      aria-label={`${side} clock ${formatClock(ms)}${running ? ', running' : ''}`}
    >
      {formatClock(ms)}
    </span>
  );
}
