import type { Color } from '@chess/shared';
import { memo, useId, useMemo } from 'react';
import { Chessboard } from 'react-chessboard';
import { uciSquares } from '../../lib/chess.ts';
import { darkSquareStyle, lastMoveStyles, lightSquareStyle } from './boardTheme.ts';

interface MiniBoardProps {
  fen: string;
  lastMove?: string;
  orientation?: Color;
}

/**
 * Small read-only board for grids (KB 09 "Board component"): no coordinates, no animation,
 * no pointer input, and memoized so a card only re-renders its board when the position changes.
 */
export const MiniBoard = memo(function MiniBoard({
  fen,
  lastMove,
  orientation = 'white',
}: MiniBoardProps) {
  // react-chessboard uses the id in DOM ids; useId's punctuation isn't selector-safe.
  const id = `mini-${useId().replace(/[^\w-]/g, '')}`;
  const squareStyles = useMemo(() => lastMoveStyles(uciSquares(lastMove)), [lastMove]);
  return (
    <div
      className="pointer-events-none aspect-square w-full overflow-hidden rounded-sm"
      aria-hidden
    >
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: false,
          showNotation: false,
          showAnimations: false,
          lightSquareStyle,
          darkSquareStyle,
          squareStyles,
        }}
      />
    </div>
  );
});
