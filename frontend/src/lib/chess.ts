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

/** Square of `color`'s king in a FEN (e.g. `e1`), or undefined. */
export function kingSquare(fen: string, color: Color): string | undefined {
  const king = color === 'white' ? 'K' : 'k';
  const rows = fen.split(' ')[0]!.split('/');
  for (let r = 0; r < rows.length; r++) {
    let file = 0;
    for (const ch of rows[r]!) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        if (ch === king) return `${String.fromCharCode(97 + file)}${8 - r}`;
        file++;
      }
    }
  }
  return undefined;
}
