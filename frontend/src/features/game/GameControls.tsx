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
      className="flex flex-1 items-center justify-center rounded-md border border-border bg-surface py-2 text-text hover:border-accent disabled:opacity-40 disabled:hover:border-border"
    >
      {props.children}
    </button>
  );
}

/** First / previous / next / latest, flip board, and the "jump to live" pill. */
export function GameControls() {
  const ply = useGameStore((s) => s.game?.ply ?? 0);
  const live = useGameStore((s) => s.game?.status === 'live');
  const viewPly = useGameStore((s) => s.viewPly);
  const setViewPly = useGameStore((s) => s.setViewPly);
  const flip = useGameStore((s) => s.flip);
  const atStart = viewPly === 0;
  const atEnd = viewPly === ply;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <IconButton label="First move" onClick={() => setViewPly(0)} disabled={atStart}>
          <ChevronsLeft size={18} aria-hidden />
        </IconButton>
        <IconButton
          label="Previous move"
          onClick={() => setViewPly(viewPly - 1)}
          disabled={atStart}
        >
          <ChevronLeft size={18} aria-hidden />
        </IconButton>
        <IconButton label="Next move" onClick={() => setViewPly(viewPly + 1)} disabled={atEnd}>
          <ChevronRight size={18} aria-hidden />
        </IconButton>
        <IconButton label="Latest move" onClick={() => setViewPly(ply)} disabled={atEnd}>
          <ChevronsRight size={18} aria-hidden />
        </IconButton>
        <IconButton label="Flip board" onClick={flip}>
          <ArrowDownUp size={18} aria-hidden />
        </IconButton>
      </div>
      {live && !atEnd && (
        <button
          type="button"
          onClick={() => setViewPly(ply)}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-live/10 py-1.5 text-sm font-medium text-live hover:bg-live/20"
        >
          <span className="size-2 rounded-full bg-live" aria-hidden />
          Live — jump to latest move
        </button>
      )}
    </div>
  );
}
