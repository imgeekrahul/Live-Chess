import type { CSSProperties } from 'react';

/** Board colours come from CSS tokens so they follow the theme (styles/index.css, KB 16). */
export const lightSquareStyle: CSSProperties = { backgroundColor: 'var(--board-light)' };
export const darkSquareStyle: CSSProperties = { backgroundColor: 'var(--board-dark)' };

/** Coordinates take the opposite square colour, like most boards. */
export const lightSquareNotationStyle: CSSProperties = { color: 'var(--board-dark)' };
export const darkSquareNotationStyle: CSSProperties = { color: 'var(--board-light)' };

/** a1 is dark: (file index + rank) odd → dark square. */
export function isDarkSquare(square: string): boolean {
  return (square.charCodeAt(0) - 97 + Number(square[1])) % 2 === 1;
}

/** Last-move highlight: a tint matched to the square colour plus an inset outline (not colour alone). */
export function lastMoveStyle(square: string): CSSProperties {
  return {
    backgroundColor: isDarkSquare(square)
      ? 'var(--board-last-move-dark)'
      : 'var(--board-last-move)',
    boxShadow: 'inset 0 0 0 2px var(--board-last-move-ring)',
  };
}

/** King in check: a red radial glow. */
export const checkStyle: CSSProperties = {
  backgroundImage:
    'radial-gradient(circle, rgb(230 40 30 / 0.85) 0%, rgb(230 40 30 / 0.35) 45%, transparent 75%)',
};

export function lastMoveStyles(
  squares: [string, string] | undefined,
): Record<string, CSSProperties> {
  if (!squares) return {};
  return { [squares[0]]: lastMoveStyle(squares[0]), [squares[1]]: lastMoveStyle(squares[1]) };
}
