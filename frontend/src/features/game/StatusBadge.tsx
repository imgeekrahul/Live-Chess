import type { GameStatus, Result } from '@chess/shared';

/** `● LIVE` with a pulsing dot, `Finished 1-0`, or `Not started` (KB 09 UX rules). */
export function StatusBadge({ status, result }: { status: GameStatus; result: Result }) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-live">
        <span className="relative flex size-2" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex size-2 rounded-full bg-live" />
        </span>
        LIVE
      </span>
    );
  }
  if (status === 'finished') {
    return (
      <span className="text-xs text-muted">
        Finished {result === '1/2-1/2' ? '½-½' : result === '*' ? '' : result}
      </span>
    );
  }
  return <span className="text-xs text-muted">Not started</span>;
}
