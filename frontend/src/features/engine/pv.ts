import { Chess } from 'chess.js';

/**
 * UCI principal variation → SAN, stopping at the first move that doesn't apply. Lives in the
 * lazily loaded engine chunk, so chess.js isn't part of the first page load.
 */
export function pvToSan(fen: string, pv: readonly string[], max = 10): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** Checkmate/stalemate positions can't be searched; report them directly. */
export function terminalState(fen: string): 'checkmate' | 'stalemate' | undefined {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  return undefined;
}
