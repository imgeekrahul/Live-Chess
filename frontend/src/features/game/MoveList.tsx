import type { MoveRecord } from '@chess/shared';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useGameStore } from './gameStore.ts';
import { moveRows } from './liveGame.ts';

/** `1. e4 e5` pairs; click a move to view it; keeps the viewed move scrolled into view. */
export function MoveList() {
  const game = useGameStore((s) => s.game)!;
  const viewPly = useGameStore((s) => s.viewPly);
  const setViewPly = useGameStore((s) => s.setViewPly);
  const rows = useMemo(() => moveRows(game), [game]);
  const scroller = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // Scroll only the list (scrollIntoView could also scroll the page).
    const box = scroller.current;
    const active = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box) return;
    if (!active) {
      if (viewPly === 0) box.scrollTop = 0;
      return;
    }
    // The box is `position: relative`, so offsetTop is already relative to it.
    const top = active.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + active.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = top + active.offsetHeight - box.clientHeight;
    }
  }, [viewPly, rows]);

  const cell = (m: MoveRecord | undefined) =>
    m ? (
      <button
        type="button"
        onClick={() => setViewPly(m.ply)}
        aria-current={m.ply === viewPly}
        className={`rounded px-2 py-0.5 text-left font-medium ${
          m.ply === viewPly ? 'bg-accent text-bg' : 'hover:bg-border/60'
        }`}
      >
        {m.san}
      </button>
    ) : (
      <span />
    );

  return (
    <div
      ref={scroller}
      className="relative max-h-60 overflow-y-auto rounded-lg border border-border bg-surface p-1 lg:max-h-none lg:flex-1"
    >
      {rows.length === 0 ? (
        <p className="p-3 text-sm text-muted">No moves yet.</p>
      ) : (
        <ol className="grid grid-cols-[2.5rem_1fr_1fr] gap-y-0.5 text-sm">
          {rows.map((r) => (
            <li key={r.number} className="contents">
              <span className="py-0.5 pr-2 text-right text-muted tabular-nums">{r.number}.</span>
              {cell(r.white)}
              {cell(r.black)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
