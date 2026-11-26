import type { Clocks, Color, GameStatus } from './game.ts';

/**
 * Remaining time to display for one side (KB 02 "Clocks", KB 09 "Clocks").
 * Only the side to move in a live game counts down, from `clocks.updatedAt`.
 * `skewMs` = serverNow - clientNow, so the client can correct for its own clock.
 */
export function displayClockMs(
  clocks: Clocks,
  side: Color,
  turn: Color,
  status: GameStatus,
  nowMs: number,
  skewMs = 0,
): number | undefined {
  const base = side === 'white' ? clocks.whiteMs : clocks.blackMs;
  if (base === undefined) return undefined;
  if (side !== turn || status !== 'live') return base;
  const elapsed = nowMs + skewMs - Date.parse(clocks.updatedAt);
  return Math.max(0, base - Math.max(0, elapsed));
}

/** `h:mm:ss` from 1 h, `m:ss` below, `m:ss.t` under 20 s. */
export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const tenths = Math.floor(clamped / 100);
    const s = Math.floor(tenths / 10);
    return `0:${String(s).padStart(2, '0')}.${tenths % 10}`;
  }
  const total = Math.floor(clamped / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
