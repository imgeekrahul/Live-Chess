import { describe, expect, it } from 'vitest';
import { displayClockMs, formatClock } from './clock.ts';

const updatedAt = '2026-11-26T12:00:00.000Z';
const t0 = Date.parse(updatedAt);
const clocks = { whiteMs: 60_000, blackMs: 30_000, updatedAt };

describe('displayClockMs', () => {
  it('counts down only the side to move in a live game', () => {
    expect(displayClockMs(clocks, 'white', 'white', 'live', t0 + 5_000)).toBe(55_000);
    expect(displayClockMs(clocks, 'black', 'white', 'live', t0 + 5_000)).toBe(30_000);
  });

  it('freezes when the game is not live', () => {
    expect(displayClockMs(clocks, 'white', 'white', 'finished', t0 + 5_000)).toBe(60_000);
  });

  it('never goes below zero or above the base', () => {
    expect(displayClockMs(clocks, 'black', 'black', 'live', t0 + 99_000)).toBe(0);
    expect(displayClockMs(clocks, 'white', 'white', 'live', t0 - 5_000)).toBe(60_000);
  });

  it('applies server/client skew', () => {
    // client clock is 2 s behind the server → skew +2000
    expect(displayClockMs(clocks, 'white', 'white', 'live', t0 + 3_000, 2_000)).toBe(55_000);
  });

  it('returns undefined when the clock is unknown', () => {
    expect(displayClockMs({ updatedAt }, 'white', 'white', 'live', t0)).toBeUndefined();
  });
});

describe('formatClock', () => {
  it.each([
    [5_400_000, '1:30:00'],
    [3_599_000, '59:59'],
    [65_000, '1:05'],
    [20_000, '0:20'],
    [19_950, '0:19.9'],
    [4_321, '0:04.3'],
    [-10, '0:00.0'],
  ])('%i ms → %s', (ms, expected) => {
    expect(formatClock(ms)).toBe(expected);
  });
});
