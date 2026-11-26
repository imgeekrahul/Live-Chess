import { START_FEN } from '@chess/shared';
import { describe, expect, it } from 'vitest';
import { pvToSan, terminalState } from './pv.ts';

describe('pvToSan', () => {
  it('converts a UCI line to SAN', () => {
    expect(pvToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('handles promotions and stops at an illegal move', () => {
    expect(pvToSan('8/P6k/8/8/8/8/7K/8 w - - 0 1', ['a7a8q', 'h7h6'])).toEqual(['a8=Q', 'Kh6']);
    expect(pvToSan(START_FEN, ['e2e4', 'e2e4'])).toEqual(['e4']);
  });
});

describe('terminalState', () => {
  it('detects mate and stalemate', () => {
    // Fool's mate
    expect(terminalState('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe(
      'checkmate',
    );
    expect(terminalState('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBe('stalemate');
    expect(terminalState(START_FEN)).toBeUndefined();
  });
});
