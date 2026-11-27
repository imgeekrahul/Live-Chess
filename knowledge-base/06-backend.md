# 06 — Backend (Node.js)

Two processes from one codebase: **worker** (ingestion) and **api** (REST + WebSocket). Run both in one process during early development via a flag (`ROLE=all|worker|api`).

## Folder layout

```
backend/src/
├── config/            env.ts (Zod-validated), logger.ts
├── domain/            GameState, normalization, move diffing (pure functions, heavily tested)
│   ├── gameState.ts
│   ├── pgn.ts         parse multi-game PGN, extract clocks/eval
│   └── diff.ts        compare old vs new move lists → 'append' | 'reset' | 'none'
├── sources/           one adapter per provider
│   ├── lichessBroadcast.ts polls /api/broadcast/top, one PGN stream per ongoing round (D-73)
│   ├── lichessBroadcastGame.ts  broadcast PGN game → GameSnapshot (ids, players, clocks)
│   ├── pgnStream.ts   splits a streamed multi-game PGN into complete games
│   (broadcast source also publishes the match catalog, rounds lists and standings as store docs, D-91)
│   ├── lichessTv.ts   polls /api/tv/channels, one game stream per featured game (D-37)
│   ├── lichessGame.ts parser: game-stream lines → GameSnapshot (UCI→SAN, board check)
│   ├── lichessClient.ts the only lichess.org caller; UA, token, 429 cooldown, 500 ms request spacing, ≤ 8 open streams
│   ├── supervisor.ts  reconnect loop with backoff + jitter
│   ├── replay.ts      fake-live game from a PGN fixture (Phase 1, dev/demo/tests)
│   ├── pgnPoller.ts
│   ├── ndjson.ts      shared text/NDJSON stream reader (watchdog, 429/HTTP errors)
│   └── types.ts       Source / SourceSink / FeaturedEntry (sources push full GameSnapshots, D-31)
├── store/             types.ts (Store + PubSub interfaces), memoryStore.ts (default, no REDIS_URL), redisStore.ts; db (Prisma) repos from Phase 2
├── worker/            index.ts – starts adapters (+ leader lock in Redis mode); ingestor.ts – snapshot → reduceGame → store + publish
├── api/
│   ├── http/          routes: events, rounds, games, players, search, health
│   └── ws/            socket server, room handlers, redis subscriber bridge
├── jobs/              Phase 1: setInterval schedulers; Phase 2+: BullMQ (needs Redis)
└── main.ts            boots worker and/or api depending on ROLE
```

## Internal domain model

```ts
// shared/src/types.ts  (shared with frontend)
export type Color = 'white' | 'black';
export type Result = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface PlayerRef {
  id: string;            // our id
  name: string;
  title?: string;        // GM, IM...
  rating?: number;
  fideId?: number;
  federation?: string;   // ISO 3166 alpha-3 / FIDE code, for flag
}

export interface MoveRecord {
  ply: number;           // 1-based
  san: string;
  uci: string;           // e2e4
  fen: string;           // position AFTER the move
  clockMs?: number;      // mover's remaining time after the move
  at?: string;           // ISO timestamp received
}

export interface GameState {
  id: string;
  source: 'lichess-broadcast' | 'lichess-tv' | 'pgn-poll' | 'replay';
  sourceId: string;
  eventId?: string;
  roundId?: string;
  white: PlayerRef;
  black: PlayerRef;
  initialFen: string;    // usually the standard start position
  moves: MoveRecord[];
  fen: string;           // current position
  turn: Color;
  clocks: { whiteMs?: number; blackMs?: number; updatedAt: string };
  status: 'scheduled' | 'live' | 'finished';
  result: Result;
  termination?: string;  // checkmate, resignation, timeout...
  ply: number;           // = moves.length; acts as the sequence number
  updatedAt: string;
}
```

## Ingestion pipeline (worker)

```
adapter receives raw data
  → validate with Zod (drop & log malformed data, never crash)
  → normalize to { meta, moves[] } using chess.js (replay moves from initialFen)
  → load previous GameState from Redis
  → diff(prev.moves, next.moves):
        'none'   → nothing (feeds often resend the same PGN)
        'append' → new plies at the end
        'reset'  → earlier moves changed or list shrank (board correction)
  → save new GameState to Redis (SET game:{id}:state, JSON)
  → persist to Postgres (upsert game, insert new moves) – batched every ~2 s   [Phase 2+]
  → PUBLISH live:game:{id}   { type: 'move' | 'reset' | 'end', ... }
  → PUBLISH live:round:{roundId} { gameId, fen, lastMove, clocks, result } (compact)
```

### Robust stream reading (NDJSON / streamed PGN)

```ts
// sketch – sources/ndjson.ts
export async function* readNdjson(url: string, init: RequestInit, signal: AbortSignal) {
  const res = await fetch(url, { ...init, signal });
  if (res.status === 429) throw new RateLimitedError();         // caller waits 60 s
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) yield JSON.parse(line);                         // empty line = keep-alive
    }
  }
}
```

Wrap every adapter in a supervisor loop:
- On disconnect → reconnect with **exponential backoff + jitter** (1 s, 2 s, 4 s … max 60 s).
- On HTTP 429 → wait **at least 60 s**.
- **Watchdog**: if no data/keep-alive for 2 min, abort and reconnect.
- After reconnect, refetch a **snapshot** (round PGN export) to fill anything missed.

### Store abstraction (decided 2026-11-26, D-7)

```ts
interface Store {
  getGame(id: string): Promise<GameState | null>;
  setGame(state: GameState, ttlMs?: number): Promise<void>;
  listLive(): Promise<string[]>;
  // ...grows with features
}
interface PubSub {
  publish(channel: string, msg: unknown): Promise<void>;
  subscribe(pattern: string, handler: (channel: string, msg: unknown) => void): Promise<() => void>;
}
```
`createStoreBundle()` returns the **Redis** implementation (ioredis 5: one command connection, one publish connection, one subscribe connection) if `REDIS_URL` is set, otherwise the **in-memory** one. In-memory mode requires `ROLE=all` (single process) and skips leader election. Boot pings the store and exits after 10 s if it is unreachable (D-70).

### Leader election
Only one worker may hold upstream connections (Redis mode only):
```
SET worker:leader <instanceId> NX PX 15000   → renew every 5 s
```
If the lock is lost, stop adapters. Prevents duplicate streams during deploys.

### Scheduling (BullMQ jobs)
| Job | Frequency | Action |
|-----|-----------|--------|
| `refresh-broadcasts` | every 2 min | Fetch list of official broadcasts; start/stop round streams for rounds that are live |
| `refresh-tv-channels` | every 15 s (in-process loop in `lichessTv.ts`, Phase 1) | Update featured games |
| `archive-finished` | every 5 min | Move finished games' final PGN to Postgres, expire Redis state after 24 h |
| `poll-pgn-urls` | every 5–10 s per round | For organizer PGN sources |

## API server

- **Fastify** for REST, **Socket.IO** attached to the same HTTP server.
- On boot: `PSUBSCRIBE live:*` on a dedicated Redis connection; for each message, `io.to(room).emit(...)`.
  - If using `@socket.io/redis-adapter`, the worker can instead emit directly to rooms through the adapter (`@socket.io/redis-emitter`) — simpler. Pick one approach, not both.
- REST reads go **Redis first, Postgres second**; cache list endpoints (`/api/live`, `/api/events`) in Redis for 5–15 s.
- Middleware: CORS (allow only our web origin), Helmet security headers, rate limiting, compression, request logging, error handler returning `{ error: { code, message } }`.
- `GET /health` (liveness) and `GET /ready` (checks Redis + Postgres) for the load balancer.

## Error-handling rules

1. A bad message from a source must **never** crash the process — validate, log, skip.
2. If chess.js rejects a move (illegal), keep the last good state, log with the raw PGN, and mark the game `degraded` — then retry from the next full snapshot.
3. Graceful shutdown on SIGTERM: stop accepting sockets, close upstream streams, flush DB batch, release leader lock.
