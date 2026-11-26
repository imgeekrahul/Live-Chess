import { describe, expect, it } from 'vitest';
import { formatScore, parseInfo, toWhitePov, whiteBarPercent } from './uci.ts';

describe('parseInfo', () => {
  it('reads depth, score and pv', () => {
    expect(
      parseInfo(
        'info depth 18 seldepth 24 multipv 1 score cp 34 nodes 1234 nps 99 time 50 pv e2e4 e7e5 g1f3',
      ),
    ).toEqual({
      depth: 18,
      multipv: 1,
      score: { kind: 'cp', value: 34 },
      pv: ['e2e4', 'e7e5', 'g1f3'],
    });
    expect(parseInfo('info depth 30 score mate -3 pv h7h8q')).toMatchObject({
      score: { kind: 'mate', value: -3 },
    });
  });

  it('ignores non-score lines and provisional bounds', () => {
    expect(parseInfo('info depth 5 currmove e2e4 currmovenumber 1')).toBeUndefined();
    expect(parseInfo('info depth 12 score cp 50 lowerbound pv e2e4')).toBeUndefined();
    expect(parseInfo('bestmove e2e4 ponder e7e5')).toBeUndefined();
    expect(parseInfo('info string NNUE evaluation using nn.nnue')).toBeUndefined();
  });
});

describe('scores', () => {
  it('converts to white point of view', () => {
    expect(toWhitePov({ kind: 'cp', value: 50 }, 'black')).toEqual({ kind: 'cp', value: -50 });
    expect(toWhitePov({ kind: 'mate', value: 2 }, 'white')).toEqual({ kind: 'mate', value: 2 });
  });

  it('formats like a chess site', () => {
    expect(formatScore({ kind: 'cp', value: 34 })).toBe('+0.34');
    expect(formatScore({ kind: 'cp', value: -120 })).toBe('−1.20');
    expect(formatScore({ kind: 'cp', value: 0 })).toBe('0.00');
    expect(formatScore({ kind: 'mate', value: 3 })).toBe('#3');
    expect(formatScore({ kind: 'mate', value: -2 })).toBe('-#2');
  });

  it('maps evals to the bar', () => {
    expect(whiteBarPercent({ kind: 'cp', value: 0 })).toBe(50);
    const plusOne = whiteBarPercent({ kind: 'cp', value: 100 });
    expect(plusOne).toBeGreaterThan(55);
    expect(plusOne).toBeLessThan(62);
    expect(whiteBarPercent({ kind: 'cp', value: -100 })).toBeCloseTo(100 - plusOne);
    expect(whiteBarPercent({ kind: 'mate', value: 4 })).toBe(100);
    expect(whiteBarPercent({ kind: 'mate', value: -1 })).toBe(0);
    expect(whiteBarPercent({ kind: 'mate', value: 0 }, true)).toBe(0);
    expect(whiteBarPercent({ kind: 'mate', value: 0 }, false)).toBe(100);
  });
});
