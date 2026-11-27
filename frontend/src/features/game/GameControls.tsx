import { ArrowDownUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useGameStore } from './gameStore.ts';

function IconButton(props: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.label}
      title={props.label}
      className="flex min-h-11 flex-1 items-center justify-center rounded-[10px] border border-border bg-surface text-text hover:border-accent disabled:opacity-40 disabled:hover:border-border"
    >
      {props.children}
    </button>
  );
}

/** First / previous / next / latest and flip board. */
export function GameControls() {
  const ply = useGameStore((s) => s.game?.ply ?? 0);
  const viewPly = useGameStore((s) => s.viewPly);
  const setViewPly = useGameStore((s) => s.setViewPly);
  const flip = useGameStore((s) => s.flip);
  const atStart = viewPly === 0;
  const atEnd = viewPly === ply;

  return (
    <div className="flex gap-2">
      <IconButton label="First move (Home)" onClick={() => setViewPly(0)} disabled={atStart}>
        <ChevronsLeft size={18} aria-hidden />
      </IconButton>
      <IconButton
        label="Previous move (←)"
        onClick={() => setViewPly(viewPly - 1)}
        disabled={atStart}
      >
        <ChevronLeft size={18} aria-hidden />
      </IconButton>
      <IconButton label="Next move (→)" onClick={() => setViewPly(viewPly + 1)} disabled={atEnd}>
        <ChevronRight size={18} aria-hidden />
      </IconButton>
      <IconButton label="Latest move (End)" onClick={() => setViewPly(ply)} disabled={atEnd}>
        <ChevronsRight size={18} aria-hidden />
      </IconButton>
      <IconButton label="Flip board (F)" onClick={flip}>
        <ArrowDownUp size={18} aria-hidden />
      </IconButton>
    </div>
  );
}

/**
 * "● Live — jump to latest move", floating over the bottom of the board while the viewer
 * is browsing history of a live game. Overlaid so it never shifts the layout.
 */
export function LivePill() {
  const ply = useGameStore((s) => s.game?.ply ?? 0);
  const live = useGameStore((s) => s.game?.status === 'live');
  const viewPly = useGameStore((s) => s.viewPly);
  const setViewPly = useGameStore((s) => s.setViewPly);
  if (!live || viewPly >= ply) return null;
  return (
    <button
      type="button"
      onClick={() => setViewPly(ply)}
      className="absolute bottom-3 left-1/2 z-10 flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-live px-4 text-sm font-semibold whitespace-nowrap text-white shadow-lg hover:brightness-110"
    >
      <span className="size-2 rounded-full bg-white" aria-hidden />
      Live — jump to latest move
    </button>
  );
}
