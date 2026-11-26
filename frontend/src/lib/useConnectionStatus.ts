import { useSyncExternalStore } from 'react';
import { getSocket } from './socket.ts';

/** `connecting` only before the first attempt settles; any failure after that is `reconnecting`. */
export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

let status: ConnectionStatus = 'connecting';

function subscribe(onChange: () => void): () => void {
  const s = getSocket();
  const set = (next: ConnectionStatus) => () => {
    status = next;
    onChange();
  };
  if (s.connected) set('connected')();
  const onConnect = set('connected');
  const onDown = set('reconnecting');
  s.on('connect', onConnect);
  s.on('disconnect', onDown);
  s.on('connect_error', onDown);
  return () => {
    s.off('connect', onConnect);
    s.off('disconnect', onDown);
    s.off('connect_error', onDown);
  };
}

/** Live-socket state, for the "Reconnecting…" banner (KB 09 UX rules). */
export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(subscribe, () => status);
}
