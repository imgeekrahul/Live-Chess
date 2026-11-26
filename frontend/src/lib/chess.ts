import type { Color } from '@chess/shared';

/** Side to move, from the FEN's second field. */
export function turnFromFen(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** `e2e4` → `['e2', 'e4']`; undefined for a missing or malformed move. */
export function uciSquares(uci: string | undefined): [string, string] | undefined {
  if (!uci || !/^[a-h][1-8][a-h][1-8]/.test(uci)) return undefined;
  return [uci.slice(0, 2), uci.slice(2, 4)];
}
