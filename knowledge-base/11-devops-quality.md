# 11 — DevOps, Testing & Quality

## Monorepo layout

```
Chess/                  (repo root)
├── frontend/           React (Vite) app
├── backend/            Node.js api + worker (Fastify + Socket.IO)
├── shared/             TS types, Zod schemas, chess helpers used by both
├── knowledge-base/     this folder
├── .github/workflows/ci.yml
├── package.json        root scripts
├── pnpm-workspace.yaml
├── .nvmrc              26
└── .env.example        (plus backend/.env.example, frontend/.env.example)
```

Use **pnpm** workspaces (D-1, D-3). Node 26 pinned in `.nvmrc` / `engines`.

## Environment variables (`.env.example`)

```
# server
NODE_ENV=development
ROLE=all                         # all | api | worker
PORT=4000
DATABASE_URL=                    # Phase 2+  e.g. postgresql://chess:chess@localhost:5432/chess
REDIS_URL=                       # empty → in-memory store (single process, ROLE=all); set → Redis, any ROLE
REDIS_PREFIX=                    # optional key/channel prefix, e.g. liveboard:
LICHESS_TOKEN=                   # personal API token (no scopes needed for public data)
LICHESS_CONTACT=                 # appended to User-Agent: LiveBoard/0.1 (+contact)
LICHESS_TV_ENABLED=              # default on (off in tests)
LICHESS_BROADCAST_ENABLED=       # default on (off in tests)
LICHESS_BROADCAST_MIN_TIER=4     # 3 all official · 4 important · 5 elite
LICHESS_BROADCAST_MAX_ROUNDS=2   # rounds streamed at once (more visible rounds are polled, D-91)
ADMIN_PASSWORD=                  # admin sign-in (≥ 12 chars); set with ADMIN_SESSION_SECRET or neither
ADMIN_SESSION_SECRET=            # ≥ 32 random chars; signs the admin cookie
LICHESS_TV_CHANNELS=best,blitz,rapid,classical
REPLAY_ENABLED=                  # default on except production
REPLAY_INTERVAL_MS=3000
WEB_ORIGIN=http://localhost:5173
SENTRY_DSN=

# web
VITE_API_URL=http://localhost:4000
VITE_WS_URL=http://localhost:4000
```

Never commit real `.env` files. Validate all env vars with Zod at startup.

## Local services

**Phase 1 needs no local services** — the backend uses the in-memory store when `REDIS_URL` is empty (D-7). Docker and Homebrew are not installed on the dev machine (D-9). For Phase 2, either install Homebrew (`brew install redis postgresql@16`) or use managed Upstash/Neon. The compose file below is kept for machines that do have Docker.

### docker-compose (optional)

```yaml
services:
  postgres:
    image: postgres:16
    environment: { POSTGRES_USER: chess, POSTGRES_PASSWORD: chess, POSTGRES_DB: chess }
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]
  redis:
    image: redis:7
    ports: ["6379:6379"]
volumes: { pgdata: {} }
```
Run Node apps on the host with hot reload (`node --watch`, `vite`) during development; containerize them for deployment.

## Scripts

| Command | Does |
|---------|------|
| `pnpm dev` | Starts frontend (Vite :5173, proxies `/api` `/health` `/socket.io`) + backend (:4000, ROLE=all, native Node TS) |
| `pnpm build` | Builds shared → backend → frontend |
| `pnpm format` / `format:check` | Prettier |
| `pnpm db:migrate` | Prisma migrations *(Phase 2)* |
| `pnpm db:seed` | Seeds a fake event with recorded games *(Phase 2)* |
| `pnpm replay <file.pgn>` *(Phase 1)* | **Replays a recorded game as if live** — essential for developing when no event is on |
| `pnpm test` / `test:e2e` | Unit/integration / Playwright |
| `pnpm lint` / `typecheck` | ESLint + `tsc --noEmit` |

## The "fake live" source (build this early)

Real events aren't always on. Create a `replay` adapter that reads a PGN fixture and emits one move every N seconds through the same pipeline. Use it for development, demos, E2E tests and load tests.

## Testing strategy

| Level | What | Tools |
|-------|------|-------|
| Unit | PGN parsing, clock extraction, move diffing (`append`/`reset`/`none`), clock display math, eval → % conversion | Vitest |
| Contract | Recorded real Lichess NDJSON/PGN responses → adapter → expected normalized events | Vitest + fixtures |
| Integration | REST endpoints against test Postgres/Redis; socket subscribe → receive move | Vitest + Supertest + socket.io-client |
| Component | MoveList navigation, follow-live pill, Clock countdown | React Testing Library |
| E2E | Open game page, replay source plays moves, board updates, reconnect after server restart | Playwright |
| Load | 10k sockets, see [10](10-realtime-scaling.md) | k6 / Artillery |

Fixtures to collect: normal game, game with move correction, game from custom FEN, game ending in each way, a round with 50 boards, malformed PGN.

## CI (GitHub Actions)

On every PR: install → lint → typecheck → unit tests → build frontend & backend. (Phase 2+: Postgres & Redis service containers; Phase 3+: Playwright smoke test.)
On main: build Docker images → deploy to staging → smoke test → manual promote to production.

## Deployment

### Vercel (D-99, 2026-11-27) — one project `liveboard`
| Part | On Vercel | Config |
|------|-----------|--------|
| Web (Vite SPA) | Service `web` (static, SPA fallback) | `vercel.json` services.web, root `frontend/` |
| API (Fastify + Socket.IO, `ROLE=api`) | Service `api` = Vercel Function exporting the Node `http.Server` (WebSockets on Fluid Compute) | entry `backend/src/vercel.ts` → `dist/vercel.js`; forces `ROLE=api` |
| Worker (`ROLE=worker`) | **Daemon** `worker`, 1 × 1 GiB in `iad1`, production only | `Dockerfile.worker` (repo root, pnpm deploy), `vercel.json` daemons |
| Redis | Marketplace (Redis Cloud free tier recommended) → `REDIS_URL` | required: API and worker only share Redis |
Routing: `/api/*`, `/socket.io/*`, `/health`, `/ready` → api; everything else → web.
Env (project): `REDIS_URL` (from the integration), `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, optional `LICHESS_TOKEN`, `LICHESS_CONTACT`, `WEB_ORIGIN` (the site URL). **Never set `ROLE` project-wide** (the daemon shares project env).
Hobby limits: WebSockets close after 300 s (client reconnects; banner waits 3 s), daemon quota 420 GB-h + 5 CPU-h a month (~2 weeks of a 24/7 worker) — Pro removes the freeze.
Local check: `vercel build --yes` builds web + api; the daemon image needs Docker (built remotely on deploy).

### Original plan

- **Web:** static build to CDN host; hashed assets cached forever, `index.html` no-cache.
- **Server:** Docker image; run separate services `api` (≥2 replicas in prod) and `worker` (1 replica, leader lock protects against duplicates during rollout).
- **Migrations:** run as a one-off job before new server version starts.
- Health checks: `/health` (liveness), `/ready` (readiness).

## Observability

| Signal | What to track |
|--------|---------------|
| Logs (pino JSON) | Adapter connects/disconnects, 429s, parse errors with game id, reset events |
| Metrics | Connected sockets, rooms count, messages/s emitted, upstream stream status per source, ingest→publish latency, REST p95, Redis/Postgres latency, Node event-loop lag |
| Errors | Sentry on web and server, with release tags |
| Alerts | Upstream stream down > 2 min during a live event; event-loop lag > 200 ms; error rate spike; zero moves received for a live round for > 10 min (likely stuck feed) |
| Uptime | External check on `/health` and the home page |

## Code conventions

- TypeScript `strict: true` everywhere.
- ESLint + Prettier, enforced in CI; conventional commits.
- Pure domain logic (`domain/`) has no I/O — easiest to test.
- Never use `any` for external data — parse with Zod.
- Feature folders on the frontend; no giant `utils.ts`.
