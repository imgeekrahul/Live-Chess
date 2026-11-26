import type { CSSProperties } from 'react';

/** Board colours come from CSS tokens so they follow the theme (see styles/index.css). */
export const lightSquareStyle: CSSProperties = { backgroundColor: 'var(--board-light)' };
export const darkSquareStyle: CSSProperties = { backgroundColor: 'var(--board-dark)' };

/** Last-move highlight: tint plus an inset outline, so it doesn't rely on colour alone. */
export const lastMoveStyle: CSSProperties = {
  backgroundColor: 'var(--board-last-move)',
  boxShadow: 'inset 0 0 0 2px var(--board-last-move-ring)',
};

export function lastMoveStyles(squares: [string, string] | undefined) {
  if (!squares) return {};
  return { [squares[0]]: lastMoveStyle, [squares[1]]: lastMoveStyle };
}
