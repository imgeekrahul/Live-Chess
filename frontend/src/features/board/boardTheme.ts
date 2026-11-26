import type { CSSProperties } from 'react';

/** Board colours come from CSS tokens so they follow the theme (see styles/index.css). */
export const lightSquareStyle: CSSProperties = { backgroundColor: 'var(--board-light)' };
export const darkSquareStyle: CSSProperties = { backgroundColor: 'var(--board-dark)' };

/** Coordinates take the opposite square colour, like most boards. */
export const lightSquareNotationStyle: CSSProperties = { color: 'var(--board-dark)' };
export const darkSquareNotationStyle: CSSProperties = { color: 'var(--board-light)' };

/** Last-move highlight: tint plus an inset outline, so it doesn't rely on colour alone. */
export const lastMoveStyle: CSSProperties = {
  backgroundColor: 'var(--board-last-move)',
  boxShadow: 'inset 0 0 0 2px var(--board-last-move-ring)',
};

/** King in check: a red radial glow. */
export const checkStyle: CSSProperties = {
  backgroundImage:
    'radial-gradient(circle, rgb(230 40 30 / 0.85) 0%, rgb(230 40 30 / 0.35) 45%, transparent 75%)',
};

export function lastMoveStyles(
  squares: [string, string] | undefined,
): Record<string, CSSProperties> {
  if (!squares) return {};
  return { [squares[0]]: lastMoveStyle, [squares[1]]: lastMoveStyle };
}
