import type { Color } from '@chess/shared';
import { useId, useMemo } from 'react';
import { Chessboard } from 'react-chessboard';
import { kingSquare, turnFromFen, uciSquares } from '../../lib/chess.ts';
import {
  checkStyle,
  darkSquareNotationStyle,
  darkSquareStyle,
  lastMoveStyles,
  lightSquareNotationStyle,
  lightSquareStyle,
} from './boardTheme.ts';

interface BoardProps {
  fen: string;
  lastMove?: string;
  /** Side to move is in check: highlight its king. */
  check?: boolean;
  orientation: Color;
  /** False when jumping several plies, so pieces don't fly across the board. */
  animate: boolean;
}

/**
 * Our board wrapper (KB 09 "Board component"), so react-chessboard stays swappable.
 * Read-only: no dragging or arrows.
 */
export function Board({ fen, lastMove, check, orientation, animate }: BoardProps) {
  const id = `board-${useId().replace(/[^\w-]/g, '')}`;
  const squareStyles = useMemo(() => {
    const styles = lastMoveStyles(uciSquares(lastMove));
    const king = check ? kingSquare(fen, turnFromFen(fen)) : undefined;
    return king ? { ...styles, [king]: { ...styles[king], ...checkStyle } } : styles;
  }, [fen, lastMove, check]);

  return (
    <div className="aspect-square w-full overflow-hidden rounded-lg shadow-sm select-none">
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: false,
          showAnimations: animate,
          animationDurationInMs: 200,
          lightSquareStyle,
          darkSquareStyle,
          lightSquareNotationStyle,
          darkSquareNotationStyle,
          squareStyles,
        }}
      />
    </div>
  );
}
