# 04 — Architecture

## High-level diagram

```
           EXTERNAL SOURCES                       OUR BACKEND (Node.js)                         CLIENTS
 ┌────────────────────────────┐     ┌──────────────────────────────────────────┐
 │ Lichess Broadcast stream   │────▶│  INGESTION WORKER(S)                      │
 │ Lichess TV feed            │────▶│  • one adapter per source                 │
 │ Organizer PGN URLs (poll)  │────▶│  • parse PGN / NDJSON (chess.js)          │
 └────────────────────────────┘     │  • normalize → GameState                  │
                                    │  • diff against previous state            │
                                    └───────┬───────────────────┬───────────────┘
                                            │ write             │ PUBLISH game:{id}
                                            ▼                   ▼
                                  ┌─────────────────┐   ┌──────────────────┐
                                  │  PostgreSQL     │   │  Redis           │
                                  │  events, rounds,│   │  hot game state, │
                                  │  games, players,│   │  pub/sub channel,│
                                  │  moves (history)│   │  caches          │
                                  └────────┬────────┘   └────────┬─────────┘
                                           │ read                │ SUBSCRIBE
                                           ▼                     ▼
                                    ┌──────────────────────────────────────────┐      ┌──────────────────┐
                                    │  API SERVER (Fastify + Socket.IO)         │◀────▶│  React app       │
                                    │  • REST: events, games, search            │ HTTP │  (browser/phone) │
                                    │  • WS rooms: game:{id}, round:{id}, home  │  WS  │  Stockfish WASM  │
                                    └──────────────────────────────────────────┘      └──────────────────┘
                                                     ▲
                                              CDN / reverse proxy (Nginx, Cloudflare)
```

## Components and responsibilities

| Component | Responsibility | Scales by |
|-----------|----------------|-----------|
| **Ingestion worker** | Talks to external sources, owns upstream connections, normalizes data, writes state, publishes changes. **Only one active instance per source** (use a Redis lock) to respect upstream rate limits. | Splitting sources across workers |
| **PostgreSQL** | Durable truth: events, rounds, games, players, final PGNs | Vertical, read replicas |
| **Redis** | Current live state of each game (fast reads for new viewers), pub/sub between worker and API servers, Socket.IO adapter, response caching | Redis cluster if huge |
| **API server** | Serves REST to the React app; holds WebSocket connections; joins sockets to rooms; forwards Redis pub/sub messages to rooms | Horizontally (N instances behind a load balancer) |
| **React app** | Static files on a CDN. Renders board, move list, clocks; runs engine locally | CDN |

## Why split worker and API server?

- Upstream (Lichess) wants **few connections**; viewers need **many**. The worker keeps 1 upstream stream; the API layer fans it out to any number of viewers.
- API servers can be restarted/scaled without dropping upstream streams.
- In early development, both can run in **one Node process** (separate modules) and be split later — keep the boundary clean via a `Store`/`PubSub` interface from day one. With no `REDIS_URL`, an **in-memory implementation** of that interface is used (single process only); with `REDIS_URL`, the Redis implementation is used and worker/api can be split.

## Data flow: a move happens

1. Player makes a move on a DGT board at the venue → organizer relays to Lichess Broadcast.
2. Our worker's open stream receives the updated PGN for that game.
3. Worker parses with chess.js, compares with Redis `game:{id}:state` → finds 1 new ply.
4. Worker updates Redis state (FEN, moves, clocks, `updatedAt`), appends move to Postgres (async/batched).
5. Worker `PUBLISH live:game:{id}` with `{type:'move', ply, san, uci, fen, clocks}` and `PUBLISH live:round:{roundId}` with a compact summary (for mini-boards).
6. Every API server subscribed to that channel emits to its Socket.IO room `game:{id}`.
7. Browser receives `game:move`, verifies `ply === localPly + 1` (else refetches full state), animates the move, resets the clock.

## Data flow: a viewer opens a game

1. React loads `/game/:id` → `GET /api/games/:id` (served from Redis, falls back to Postgres) → renders the board immediately.
2. Opens socket (or reuses), emits `game:subscribe {gameId}` → server joins room and replies with the current `ply` so the client can detect any gap that happened between the REST call and the subscription.
3. Receives live moves from then on.

## Key architectural decisions (ADRs, short form)

| # | Decision | Reason |
|---|----------|--------|
| ADR-1 | Backend is the only consumer of external feeds | Upstream rate limits; single normalization point |
| ADR-2 | Socket.IO (not raw `ws`) | Rooms, auto-reconnect, Redis adapter, fallback transports out of the box |
| ADR-3 | Redis for hot state + pub/sub | Sub-ms reads for new viewers; decouples workers and API servers |
| ADR-4 | Engine eval runs **client-side** (Stockfish WASM) | Zero server CPU cost; scales with viewers automatically |
| ADR-5 | Send full state on (re)subscribe, deltas afterwards, `ply` as sequence number | Simple gap detection; robust to reconnects and move corrections |
| ADR-6 | TypeScript on both ends with a shared `types` package | One definition of `GameState`, events, and API responses |
| ADR-7 | Monorepo with pnpm workspaces: `frontend/`, `backend/`, `shared/` (updated 2026-11-26) | Shared types, single CI |
| ADR-8 | Store + pub/sub behind an interface; in-memory implementation when `REDIS_URL` is unset | Zero-install local dev; Redis in prod (D-7) |
| ADR-9 | Postgres deferred to Phase 2 | Phase 1 (one live game) needs only hot state (D-8) |
| ADR-10 | Vite SPA, not Next.js | Simpler; backend serves API + OG images (D-12) |
| ADR-11 | react-chessboard (MIT), not chessground (GPL-3.0) | Keep frontend licence permissive (D-14) |
