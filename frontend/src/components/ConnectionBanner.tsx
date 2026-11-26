import { useConnectionStatus } from '../lib/useConnectionStatus.ts';

/** Thin banner while the live socket is down, so stale data is never shown silently. */
export function ConnectionBanner() {
  const status = useConnectionStatus();
  if (status !== 'reconnecting') return null;
  return (
    <div
      role="status"
      className="border-b border-border bg-live/10 px-4 py-1.5 text-center text-xs text-text"
    >
      Reconnecting to live updates…
    </div>
  );
}
