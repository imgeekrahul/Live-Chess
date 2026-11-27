# 13 — Roadmap & Build Plan

Each phase ends with something usable. Durations assume 1–2 developers.

> Updated 2026-11-26 per [15-decisions](15-decisions.md). **Current target: Phase 0 + Phase 1**, built in small reviewed chunks.

## Phase 0 — Foundations (week 1)
- [x] `git init`; pnpm workspaces with `frontend/`, `backend/`, `shared/`; TypeScript strict, ESLint, Prettier; `.nvmrc` = 26.
- [x] Backend skeleton: Fastify + `/health` + `/ready`, env validated with Zod, pino logger, `Store`/`PubSub` interface with **in-memory** implementation, graceful shutdown.
- [x] Frontend skeleton: Vite + React + Tailwind v4 + React Router, theme (system + toggle), layout/header/footer, placeholder Home/Game/About/404 pages.
- [x] Shared types: `GameState`, `MoveRecord`, `GameSummary`, `LiveResponse`, socket event payloads + typed event maps (Zod).
- [x] CI pipeline (GitHub Actions): lint, format check, typecheck, test, build. (Not yet run on GitHub — no remote.)
- [x] Collect real fixtures: Lichess TV NDJSON + broadcast top/round/stream samples (`backend/fixtures/lichess/`).
- ~~docker-compose + Prisma~~ → moved to Phase 2 (D-8, D-9).

## Phase 1 — One live game end-to-end (weeks 2–3)
- [x] `domain/pgn.ts` + `domain/diff.ts` + `domain/gameState.ts` (reducer) with unit tests (append / reset / none, clocks).
- [x] **Replay adapter** (fake live game from PGN, simulated clocks, restarts as a new game).
- [x] Lichess TV adapter: Top rated + Blitz/Rapid/Classical (channel poll + per-game streams, D-37), with reconnect, backoff, watchdog, 429 cooldown. Verified against live lichess.org.
- [x] **Redis implementation** of `Store`/`PubSub` (ioredis) behind the existing interface + worker leader lock; API/worker split tested with ioredis-mock (real Redis run pending, D-72).
- [x] Store state + pub/sub (in-memory); Ingestor (ordered per game, throttled home updates); Socket.IO `/live` with `game:subscribe`, `home:subscribe`, 20-subscription cap.
- [x] `GET /api/games/:id`, `GET /api/live` (featured list).
- [x] React home page: featured games grid of live mini boards (live via `home:update`, skeletons, empty/error states).
- [x] React game page: board, player bars, clocks, move list, navigation, follow-live ("jump to latest" pill), flip, result line, 404 state.
- [x] Keyboard shortcuts + `?ply=` deep links; move sounds (off by default); reconnecting banner + skeletons.
- [x] Engine eval bar (Stockfish 19 lite WASM in a Web Worker, lazy-loaded) — pulled forward from Phase 3.
- [~] Vitest unit tests: PGN parsing, diffing, clock math (shared), ingestor, replay, routes, socket — done; frontend game store pending.
- **Milestone:** open `/` and `/game/:id` and watch Lichess TV games update live; client recovers after a server restart.

## Revamp (owner request 2026-11-27, design in [16](16-design.md))
- [x] **Chunk 1 — backend API:** match catalog + admin settings in the store, admin login (password + signed cookie), `/api/matches*`, standings proxy, worker follows the matches the admin switched on (stream + polling, D-91). Verified live.
- [x] **Chunk 2 — viewer frontend:** new tokens/fonts, screen 1 (matches list), screen 2 (match boards + round tabs), screen 3 (board + players + standings).
- [x] **Chunk 3 — admin UI:** `/admin` login, A1 live matches with switches/feature star, A2 match settings.
- [ ] **Deploy to Vercel** (D-99): config + project `liveboard` done; waiting on Redis provisioning, env vars and the first production deploy (owner approval).

## Phase 2 — Tournaments (weeks 4–5)
- [x] Lichess Broadcast adapter: list broadcasts, stream live rounds (top board of each round featured on home; verified live, D-73..D-79).
- [ ] Decide Redis/Postgres hosting for dev (Homebrew vs Upstash/Neon); add Prisma schema + first migration.
- [ ] Event/Round/Game persistence in Postgres; player normalization (FIDE id).
- [ ] REST: `/api/live` ✅, `/api/rounds/:id` ✅ (hot store, D-80); `/api/events`, `/api/events/:id` (need Postgres).
- [x] `round:subscribe` with batched `round:board` updates (D-81).
- [ ] Pages: Home (live now) ✅, **Round boards grid ✅ (D-83)**; Events list, Event page, standings (need Postgres).
- [ ] Finished-game replay and PGN download.
- **Milestone:** during a real broadcast, the site shows every board of the round live.

## Phase 3 — Polish & launch (weeks 6–7)
- [ ] Responsive/mobile pass, dark mode, skeletons, empty/error/reconnecting states.
- [ ] Accessibility pass.
- [ ] Integration tests + Playwright E2E.
- [ ] Search (players, events) with pg_trgm.
- [ ] SEO meta + OG images; About/attribution, Terms, Privacy pages.
- [ ] Sentry, metrics, alerts, uptime checks; rate limiting; CSP.
- [ ] Load test 10k sockets on one game.
- [ ] Deploy: CDN for web, api ×2 + worker ×1, managed Postgres/Redis.
- **Milestone:** public v1 launch.

## Phase 4 — Growth features (after launch, driven by usage data)
- Follow players (localStorage) + highlight on home; browser notifications.
- Embeddable board widget (`/embed/game/:id`).
- Multi-board view (2–4 games at once).
- Opening names (ECO) from open dataset; cloud-eval proxy for instant evals.
- Optional accounts to sync follows across devices.
- Admin panel: feature/hide events, fix player names, add organizer PGN URL sources.
- Additional sources: organizer PGN polling, direct DGT partnerships.
- Localization (i18n) — e.g. Hindi, Spanish, Russian.

## Definition of done (every feature)
- Typed end-to-end, input validated.
- Tests for domain logic; E2E for user-visible flows.
- Works on a 360 px wide phone and in dark mode.
- Handles loading, empty, error, and reconnecting states.
- No new console errors; Lighthouse performance ≥ 90 on the page touched.

## Top risks & mitigations

| Risk | Mitigation |
|------|------------|
| Dependence on Lichess as the main source | Source-adapter abstraction; add PGN-poll adapter; build organizer relationships |
| No live events during development | Replay adapter + fixtures |
| Traffic spikes at big events | CDN caching of REST, Redis fan-out, load tests before major events, autoscaling |
| Broadcast move corrections confuse viewers | `reset` event path, tested with fixtures |
| Feature creep back into "messy" | Keep/Drop table in [01](01-product-scope.md); every new feature must help find or follow a game |
| Licensing (GPL board/engine, piece sets, broadcast rights) | Decide early (see [12](12-security-legal.md)); track assets |
