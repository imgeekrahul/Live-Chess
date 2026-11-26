import {
  SOCKET_NAMESPACE,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@chess/shared';
import { io, type Socket } from 'socket.io-client';
import { API_URL } from './config.ts';

export type LiveSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: LiveSocket | undefined;

/** One shared connection to the `/live` namespace, created on first use (KB 09 `lib/socket.ts`). */
export function getSocket(): LiveSocket {
  socket ??= io(`${API_URL}${SOCKET_NAMESPACE}`, {
    // Skip the HTTP long-polling warm-up; every target browser has WebSockets.
    transports: ['websocket'],
  });
  return socket;
}
