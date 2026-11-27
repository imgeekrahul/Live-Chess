/** Red means live, nothing else (KB 16). */
export function LiveBadge({ label = 'LIVE', size = 'md' }: { label?: string; size?: 'sm' | 'md' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-live-tint font-bold tracking-wide text-live-text ${
        size === 'sm' ? 'px-0 bg-transparent text-xs' : 'px-2 py-0.5 text-xs'
      }`}
    >
      <span className="relative flex size-1.5" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-1.5 rounded-full bg-live" />
      </span>
      {label}
    </span>
  );
}
