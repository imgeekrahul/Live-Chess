# 10 — Real-time & Scaling

## Traffic shape

Chess viewing is **spiky**: near-zero most of the time, then 10–100× during a World Championship game or a dramatic final round. Design for bursts.

- A classical game: ~1 move per minute per board → tiny upstream volume.
- Downstream: each move is sent to *every* viewer. 1 move × 50,000 viewers = 50,000 small messages (~200 bytes) — fine with fan-out done right.
- The expensive part is **connection count** and **thundering herds** (everyone reconnects/refetches at once after a deploy or blip).

## Fan-out design

```
1 worker ──PUBLISH──▶ Redis ──▶ API instance 1 ──▶ 10k sockets
                         └────▶ API instance 2 ──▶ 10k sockets
                         └────▶ API instance N ──▶ ...
```

- Socket.IO **rooms** per game/round/home: `io.to('game:123').emit(...)` is O(viewers in room) on each instance.
- **Redis adapter** (`@socket.io/redis-adapter`) or **redis-emitter** in the worker broadcasts across instances.
- A single Node instance can typically hold **10k–30k** idle-ish WebSocket connections (depends on memory/CPU; load-test it).

## Load balancing requirements

- WebSocket upgrade must be allowed (`Upgrade` / `Connection` headers in Nginx).
- **Sticky sessions** are required if Socket.IO's HTTP long-polling fallback is enabled. Simpler: configure the client with `transports: ['websocket']` and skip stickiness (lose long-poll fallback for very restrictive networks — acceptable trade-off for most).
- Idle timeouts on LB ≥ 60 s; Socket.IO ping interval (25 s default) keeps connections alive.

## Message efficiency

- Send **deltas** (one move) not full state; full state only on subscribe / reset / gap.
- Keep payloads small: short field names are unnecessary at this scale, but don't send the full move list per move.
- Enable WebSocket compression (`perMessageDeflate`) only if you measure a benefit — it costs CPU per connection.
- **Round rooms**: a round has up to ~100 boards; batch `round:board` updates every 500 ms–1 s per round instead of per move to avoid UI churn.
- **Viewer counts**: compute periodically (every 10 s) and broadcast; never per join/leave.

## Reconnection & thundering herd

- Client: Socket.IO reconnects with backoff (configure `reconnectionDelay: 1000`, `reconnectionDelayMax: 10000`, `randomizationFactor: 0.5`).
- After reconnect the client re-subscribes; server acks with current `ply` → client refetches only if behind.
- Game REST responses come from **Redis** (fast) and are cached at the **CDN for 1–2 s** (`Cache-Control: public, max-age=1, stale-while-revalidate=5`) so 50k simultaneous refetches hit the CDN, not Node.
- Rolling deploys: drain one instance at a time; send a `server:restarting` hint so clients reconnect with extra jitter.

## Caching layers

| Layer | What | TTL |
|-------|------|-----|
| CDN | Static frontend assets (hashed filenames) | 1 year, immutable |
| CDN | `GET /api/live`, `/api/events`, `/api/rounds/:id`, `/api/games/:id` | 1–30 s + stale-while-revalidate |
| Redis | Live game state, list responses | until changed / 5–60 s |
| Browser | TanStack Query cache | `staleTime` 5–30 s |
| Browser | Socket updates applied directly to the query cache / store | live |

## Capacity planning (rough starting point)

| Concurrent viewers | Setup |
|--------------------|-------|
| < 5k | 1 small VM/container running api+worker, managed Postgres + Redis |
| 5k–50k | 2–4 API instances, 1 worker, Redis adapter, CDN caching on REST |
| 50k+ | Autoscaling API pool, dedicated Redis, consider a managed pub/sub WebSocket service (Ably, Pusher, AWS API Gateway WS) or uWebSockets.js-based server |

## Load testing

- Use **k6** (has WebSocket support) or **Artillery** (has a Socket.IO engine).
- Scenario: 10k sockets subscribe to one game; worker replays a recorded game at 1 move/s; measure p95 delivery latency and server CPU/memory.
- Scenario: kill an API instance → all its clients reconnect; verify no error spike and that REST is served by cache.

## Latency targets

| Hop | Target |
|-----|--------|
| Source → our worker | depends on source (broadcast boards often add their own delay) |
| Worker receive → Redis publish | < 50 ms |
| Publish → browser | < 300 ms p95 |
| Browser render | < 16 ms (one frame) |

Note: elite OTB events sometimes impose a **deliberate broadcast delay** (e.g. 15 min) for anti-cheating. Display this to viewers if the source indicates it.
