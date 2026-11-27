import { useEffect, useState } from 'react';
import { useConnectionStatus } from '../lib/useConnectionStatus.ts';

/** Only shown if a reconnect takes longer than this (hosting closes sockets every few minutes). */
const SHOW_AFTER_MS = 3000;

/** Thin banner while the live socket is down, so stale data is never shown silently. */
export function ConnectionBanner() {
  const status = useConnectionStatus();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (status !== 'reconnecting') return;
    const t = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => {
      clearTimeout(t);
      setVisible(false);
    };
  }, [status]);

  if (!visible || status !== 'reconnecting') return null;
  return (
    <div
      role="status"
      className="border-b border-border bg-live-tint px-4 py-1.5 text-center text-xs text-text"
    >
      Reconnecting to live updates…
    </div>
  );
}
