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
        className={`rounded-md px-2 py-1.5 text-left font-medium ${
          m.ply === viewPly ? 'bg-accent text-on-accent' : 'hover:bg-surface-2'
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
      className="relative max-h-[460px] overflow-y-auto rounded-[14px] border border-border bg-surface p-2"
    >
      {rows.length === 0 ? (
        <p className="p-3 text-sm text-muted">No moves yet.</p>
      ) : (
        <ol className="grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)] gap-y-0.5 text-sm">
          {rows.map((r) => (
            <li key={r.number} className="contents">
              <span className="px-2 py-1.5 text-right text-muted tabular-nums">{r.number}.</span>
              {cell(r.white)}
              {cell(r.black)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
