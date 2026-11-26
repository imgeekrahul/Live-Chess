# 05 — Tech Stack

Mandated: **ReactJS** (frontend) and **Node.js** (backend). Everything else below is a recommendation with reasoning. Use **TypeScript** everywhere — chess data has many shapes and the type checker pays for itself quickly.

> Pin exact versions in `package.json` and check each library's current major version/API before starting (e.g. react-chessboard changed its props API between major versions).

## Frontend

| Concern | Choice | Why / notes |
|---------|--------|-------------|
| Build tool | **Vite** ✅ decided (D-12) | Fast dev server, simple config. (Next.js only if SEO for event/game pages becomes a priority.) |
| Language | TypeScript | Shared types with backend |
| UI library | **React 18/19** | Mandated |
| Routing | **React Router** | Standard |
| Server data | **TanStack Query** | Caching, refetch, loading states for REST |
| Client state | **Zustand** | Tiny store for live game state, settings (theme, board flip, eval on/off) |
| Real-time | **socket.io-client** | Matches server |
| Chess board | **react-chessboard** (MIT) ✅ decided (D-14) | React-native board, drag disabled for viewing, square highlighting, arrows. Alternative: **chessground** (Lichess's board, excellent performance & mobile) — but it's **GPL-3.0**, which would force our frontend to be GPL. |
| Chess logic | **chess.js** | Parse PGN/FEN, validate, SAN ↔ UCI, history |
| Engine | **Stockfish WASM** (e.g. `stockfish` npm package / lichess-org `stockfish.wasm`) in a **Web Worker** | Eval bar without server cost. Note Stockfish is GPL-3 — distributing it as a separate worker file is common practice, but confirm your licence obligations. |
| Styling | **Tailwind CSS v4** ✅ (+ CSS variables for theme) | Fast, consistent; dark mode = follow system + manual toggle (D-15) |
| Components | Headless (Radix UI) or hand-rolled | Avoid heavy UI kits — keep it clean |
| Icons | lucide-react | Light, consistent |
| Virtualized lists | `@tanstack/react-virtual` | Long move lists / big event lists |
| Date/time | `date-fns` | Event schedules, time zones |
| Testing | **Vitest** + **React Testing Library**, **Playwright** for E2E | |

## Backend

| Concern | Choice | Why / notes |
|---------|--------|-------------|
| Runtime | **Node.js 26 LTS** ✅ | Mandated; native `fetch` + web streams for NDJSON |
| Package manager | **pnpm** workspaces ✅ (D-3) | `frontend/`, `backend/`, `shared/` |
| HTTP framework | **Fastify** ✅ decided (D-6) | Speed, schema validation, good TS support |
| Real-time | **Socket.IO** + `@socket.io/redis-adapter` | Rooms, reconnect, multi-instance broadcast |
| Chess logic | **chess.js** | Same library as frontend |
| Database | **PostgreSQL 16+** — from **Phase 2** (D-8) | Relational data (event → round → game → moves), full-text search for players/events |
| ORM | **Prisma** (or Drizzle) | Typed queries, migrations |
| Cache / pub-sub | **Redis 7** (client: `ioredis`) | Hot state, pub/sub, locks, rate-limit counters. **In-memory fallback** when `REDIS_URL` unset (D-7) |
| Background jobs | **BullMQ** (Redis-backed) — Phase 1 uses plain `setInterval` schedulers | Scheduled tasks: refresh event lists, archive finished games, poll PGN URLs |
| Validation | **Zod** | Validate external feed data and API input; share schemas with frontend |
| Logging | **pino** | Fast structured JSON logs |
| Config | `dotenv` + Zod-validated env | Fail fast on missing config |
| Testing | **Vitest** + **Supertest**; recorded PGN/NDJSON fixtures | Replay real feeds in tests |

## Infrastructure

| Concern | Choice |
|---------|--------|
| Containers | Docker for deployment images. **Not used locally for now** — Docker/Homebrew not installed on dev machine (D-9) |
| Frontend hosting | Vercel / Netlify / Cloudflare Pages / S3 + CloudFront |
| Backend hosting | Any container host: Render, Railway, Fly.io, AWS ECS, DigitalOcean. **Must support long-lived WebSocket connections.** |
| Managed DB | Neon / Supabase / RDS (Postgres); Upstash / Redis Cloud / ElastiCache (Redis) |
| Reverse proxy | Nginx or the platform's LB — enable WebSocket upgrade + sticky sessions (see [10](10-realtime-scaling.md)) |
| CDN / DDoS | Cloudflare |
| Monitoring | Sentry (errors, both ends), Prometheus + Grafana or a hosted APM, UptimeRobot |
| Analytics | Plausible / Umami (privacy-friendly, no cookie banner needed in many cases) |
| CI/CD | GitHub Actions |

## Package list (starting point)

```bash
# frontend (frontend/)
react react-dom react-router-dom @tanstack/react-query zustand socket.io-client \
chess.js react-chessboard stockfish tailwindcss lucide-react date-fns zod

# backend (backend/)  — Phase 1 subset; prisma/@prisma/client/bullmq added in Phase 2
fastify @fastify/cors @fastify/helmet @fastify/rate-limit socket.io @socket.io/redis-adapter \
ioredis chess.js zod pino dotenv

# shared (shared/)
zod

# dev / test (both)
typescript vitest @testing-library/react eslint prettier   # playwright + supertest in Phase 3; no tsx (D-23)
```
