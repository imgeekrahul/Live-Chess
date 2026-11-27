import type { Server as HttpServer } from 'node:http';
import { Server, type Namespace } from 'socket.io';
import {
  GameSubscribeSchema,
  MAX_SUBSCRIPTIONS_PER_SOCKET,
  RoundSubscribeSchema,
  SOCKET_NAMESPACE,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@chess/shared';
import type { Logger } from '../../config/logger.ts';
import type { PubSub, Store } from '../../store/index.ts';

interface SocketData {
  subscriptions: Set<string>;
}

type LiveServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
type LiveNamespace = Namespace<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const FORWARDED = new Set<string>([
  'game:move',
  'game:reset',
  'game:end',
  'game:meta',
  'home:update',
  'round:board',
  'viewers',
]);

/** Maps a bus channel to the Socket.IO room that should receive it (KB 08 ↔ KB 07). */
export function roomForChannel(channel: string): string | null {
  if (channel === 'live:home') return 'home';
  const m = /^live:(game|round):(.+)$/.exec(channel);
  return m ? `${m[1]}:${m[2]}` : null;
}

export interface LiveSocketDeps {
  store: Store;
  pubsub: PubSub;
  logger: Logger;
  origins: string[];
}

export interface LiveSocket {
  io: LiveServer;
  close(): Promise<void>;
}

/** Socket.IO `/live` namespace + bridge from the pub/sub bus to rooms (KB 06 "API server"). */
export async function attachLiveSocket(
  httpServer: HttpServer,
  { store, pubsub, logger, origins }: LiveSocketDeps,
): Promise<LiveSocket> {
  const io: LiveServer = new Server(httpServer, {
    cors: { origin: origins },
    serveClient: false,
    maxHttpBufferSize: 10_000, // clients only send tiny messages (KB 12)
  });
  const nsp: LiveNamespace = io.of(SOCKET_NAMESPACE);

  nsp.on('connection', (socket) => {
    socket.data.subscriptions = new Set();
    const subs = socket.data.subscriptions;

    const join = (room: string): string | null => {
      if (!subs.has(room) && subs.size >= MAX_SUBSCRIPTIONS_PER_SOCKET) {
        return 'TOO_MANY_SUBSCRIPTIONS';
      }
      subs.add(room);
      void socket.join(room);
      return null;
    };
    const leave = (room: string) => {
      subs.delete(room);
      void socket.leave(room);
    };

    socket.on('game:subscribe', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const parsed = GameSubscribeSchema.safeParse(payload);
      if (!parsed.success) return ack({ ok: false, error: 'BAD_REQUEST' });
      const game = await store.getGame(parsed.data.gameId).catch(() => null);
      if (!game) return ack({ ok: false, error: 'GAME_NOT_FOUND' });
      const err = join(`game:${game.id}`);
      ack(err ? { ok: false, error: err } : { ok: true, ply: game.ply });
    });

    socket.on('game:unsubscribe', (payload) => {
      const parsed = GameSubscribeSchema.safeParse(payload);
      if (parsed.success) leave(`game:${parsed.data.gameId}`);
    });

    socket.on('home:subscribe', (_payload, ack) => {
      const err = join('home');
      if (typeof ack === 'function') ack(err ? { ok: false, error: err } : { ok: true });
    });

    socket.on('home:unsubscribe', () => leave('home'));

    socket.on('round:subscribe', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const parsed = RoundSubscribeSchema.safeParse(payload);
      if (!parsed.success) return ack({ ok: false, error: 'BAD_REQUEST' });
      const round = await store.getRound(parsed.data.roundId).catch(() => null);
      if (!round) return ack({ ok: false, error: 'ROUND_NOT_FOUND' });
      const err = join(`round:${round.id}`);
      ack(err ? { ok: false, error: err } : { ok: true });
    });

    socket.on('round:unsubscribe', (payload) => {
      const parsed = RoundSubscribeSchema.safeParse(payload);
      if (parsed.success) leave(`round:${parsed.data.roundId}`);
    });
  });

  const unsubscribe = await pubsub.subscribe('live:*', (channel, message) => {
    const room = roomForChannel(channel);
    const msg = message as { event?: unknown; payload?: unknown } | null;
    if (!room || typeof msg?.event !== 'string' || !FORWARDED.has(msg.event)) {
      logger.warn({ channel }, 'dropping unroutable bus message');
      return;
    }
    // Event name and payload were produced by our own worker from the shared types.
    (nsp.to(room).emit as (event: string, payload: unknown) => boolean)(msg.event, msg.payload);
  });

  return {
    io,
    async close() {
      await unsubscribe();
      io.disconnectSockets(true);
      io.engine.close(); // the HTTP server itself is closed by Fastify
    },
  };
}
