import type { Color } from '@chess/shared';
import { turnFromFen } from '../../lib/chess.ts';
import { useEngineStore } from './engineStore.ts';
import { formatScore, whiteBarPercent } from './uci.ts';

/**
 * Vertical eval bar beside the board; white's share grows from white's side of the board.
 * Keeps the previous value while the next position is being analysed, so it glides instead
 * of snapping back to equal.
 */
export function EvalBar({ orientation }: { orientation: Color }) {
  const ev = useEngineStore((s) => s.eval);
  const white = ev
    ? whiteBarPercent(
        ev.score,
        ev.score.kind === 'mate' && ev.score.value === 0 && turnFromFen(ev.fen) === 'white',
      )
    : 50;
  const label = ev ? `Evaluation ${formatScore(ev.score)}` : 'Evaluation pending';
  return (
    <div
      className={`relative w-3 shrink-0 overflow-hidden rounded-sm bg-neutral-800 sm:w-4 ${
        orientation === 'white' ? '' : 'rotate-180'
      }`}
      role="img"
      aria-label={label}
      title={label}
    >
      <div
        className="absolute inset-x-0 bottom-0 bg-neutral-100 transition-[height] duration-500 ease-out motion-reduce:transition-none"
        style={{ height: `${white}%` }}
      />
      <div className="absolute inset-x-0 top-1/2 h-px bg-live/70" aria-hidden />
    </div>
  );
}
