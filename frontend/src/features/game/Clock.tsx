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

const LOW_TIME_MS = 10_000;

/** One side's clock; only the running clock subscribes to the shared ticker. */
export function Clock({ clocks, side, turn, status, frozen = false, size = 'sm' }: ClockProps) {
  const running = !frozen && status === 'live' && side === turn;
  const now = useNow(running);
  const ms = displayClockMs(clocks, side, turn, running ? 'live' : 'finished', now);
  if (ms === undefined) return null;
  const tone = !running
    ? 'text-muted'
    : ms < LOW_TIME_MS
      ? 'bg-live text-white'
      : 'bg-text text-bg';
  return (
    <span
      className={`rounded font-mono tabular-nums ${size === 'lg' ? 'px-2 py-0.5 text-lg' : 'px-1.5 text-sm'} ${tone}`}
      aria-label={`${side} clock ${formatClock(ms)}${running ? ', running' : ''}`}
    >
      {formatClock(ms)}
    </span>
  );
}
