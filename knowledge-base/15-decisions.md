# 15 — Decision Log

Decisions taken with the product owner. Newest first. When a decision here conflicts with older text elsewhere in the knowledge base, **this file wins** (and the other file should be fixed).

## 2026-11-28 — Hosting cost comparison

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-100 | Hosting cost (launch only) | Estimate in [17-hosting-costs](17-hosting-costs.md), bare minimum at launch: Vercel Pro ~$20–28/mo (as configured), AWS Lightsail single VM ~$7–12/mo, GCP VM ~$0–15/mo; `.com` domain ~$15/yr. Growth/scale scenarios, developer time and optional extras dropped. Provider/plan choice is the owner's. | Owner: startup, only the initial cost matters; "cut-to-cut" costs only. |

## 2026-11-27 — Design revamp (owner approved the design board)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-84 | Design | Design board approved: https://claude.ai/artifact/2ncHpQAVZLBUTLBgV3ZCZp; written spec in [16-design](16-design.md) (tokens, five screens). The old dark-green look and the home grid of boards (D-17, D-50, D-78 ordering) are **replaced**. | Owner: "the UI is not looking amazing"; wants list → boards → board+players+standings. |
| D-85 | Viewer flow | `/` = list of live **matches** (no boards); `/match/:eventId` = all boards with round tabs; `/game/:id` = board + player cards + moves + standings. | Owner's sequence. |
| D-86 | Admin | An admin area decides what the site shows: per match **Show on site**, one **Featured** match, display name, category, order, hidden boards, featured board. Changes apply within a second. | Owner request. |
| D-87 | Admin sign-in (**default chosen; owner didn't answer**) | One shared admin password `ADMIN_PASSWORD` (env) → HMAC-signed, httpOnly, `SameSite=Strict` cookie (12 h) using `ADMIN_SESSION_SECRET`; login rate-limited; admin API disabled when unset. Multiple admin accounts later (needs Postgres). | Simplest secure option without a database. |
| D-88 | Default visibility | A match the admin has never touched is shown if its Lichess tier ≥ `LICHESS_BROADCAST_MIN_TIER` (4); any admin choice overrides it. Settings live in the store (`match-settings`; Redis in production, lost on restart in memory mode). | Site isn't empty before the admin acts. |
| D-89 | Standings | From Lichess `GET /broadcast/{tourId}/players` (rank, score, played, performance), cached 60 s. No Postgres needed for standings. | Verified live; real data instead of computing from partial results. |
| D-91 | Following many rounds | The first `LICHESS_BROADCAST_MAX_ROUNDS` (2) visible ongoing rounds get a **stream**; up to 8 more are **polled** (`GET /api/broadcast/round/{id}.pgn` every 30 s, no stream slot). Tournament rounds lists + standings refresh every **2 min** per visible tournament (max 8). | Live test: admin-visible matches beyond the stream budget had no boards, and a boot burst of refreshes caused a 429. After the change: 0 × 429 in 2.5 min with 5 rounds followed. |
| D-92 | Public list window | Viewers see visible matches that are **live or start within 24 h**; the admin sees everything Lichess lists (~50). | Lichess "active" includes rounds weeks away. |
| D-93 | Lichess TV as a match | TV is one match (`lichess-tv`) with one round (`lichess-tv-now`) whose boards are the channel games, so screens 1–3 treat it like a tournament (no standings). | One flow for everything. |
| D-94 | Screen 1 freshness | The match list **polls `/api/matches` every 15 s** (no socket); screen 2 boards stay live via `round:board`, screen 3 via the game socket. Standings refetch every 60 s. | Counts change slowly; one fewer socket room. |
| D-95 | Fonts & tokens in code | Inter + Space Grotesk **self-hosted** via `@fontsource-variable/*` (no Google Fonts request; CSP-friendly). Tokens from KB 16 in `styles/index.css` with a **dark set** (bg `#0F1216`, surface `#171B21`, accent `#7DA2FF`, live `#FF6B5E`). Running clock = inverse pill, < 1 min = red. | Matches the board; privacy; dark mode was not drawn. |
| D-96 | URLs | `/` matches · `/match/:matchId?round=` boards · `/game/:id` board page. Old `/round/:id` links redirect to their match. The old home grid, `/api/live` usage and featured-card components were removed from the frontend (the endpoint stays for now). | KB 16 flow. |
| D-97 | Admin UI | `/admin/*` is a **separate lazy chunk** with its own routes and layout (dark sidebar, worker heartbeat, sign out). A1 switches and the feature star save **immediately** (optimistic, rolled back on error); A2 is a form that saves **only changed fields** on "Save changes" (so automatic defaults like category stay automatic). Session expiry → redirect to `/admin/login?next=`. | KB 16; viewers never download admin code. |
| D-98 | Admin rounds endpoint | `GET /api/admin/rounds/:id` returns **all** boards (hidden ones too) so A2 can show their players; the public `/api/rounds/:id` keeps leaving them out. | Found in end-to-end testing. |
| D-99 | Deployment shape | Vercel **Services** (web + api Function with Socket.IO) + **Daemon** (worker) + Marketplace Redis, one project `liveboard`, starting on the **Hobby** plan (free; owner chose Vercel but not a plan). Behind the proxy Fastify trusts `x-forwarded-for` in production (admin login limiter per visitor). | Owner: "host it in vercel app"; free options first, Pro later without code changes. |
| D-90 | Revamp order | Three chunks with owner review between them: backend API → viewer frontend → admin UI. | Step-by-step workflow (D-21). |

## 2026-11-27 — Phase 2 part 2 (live round page)

Hosting for Redis/Postgres is still undecided, so this milestone ("every board of a round live", KB 13) is built on the hot store only.

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-80 | Round storage | `RoundInfo` (id, eventId, eventName, name, status, sourceUrl, `boards[{board, gameId}]`, updatedAt) stored as **one JSON value** `round:{id}`; finished rounds expire after 24 h. `Store.getGames(ids)` reads a whole round in one `MGET`. Sources call `sink.setRound()` when a new board appears and when a round ends. | Simpler than a sorted set + separate meta key; Postgres will hold history later. |
| D-81 | Round updates | Ingestor collects changed games per round and publishes **one `round:board` per round every 500 ms** with their latest `GameSummary` (incl. board number). Socket `round:subscribe` joins `round:{id}` (404-style ack if unknown). | KB 10 batching: a 50-board round would otherwise emit dozens of messages per second. |
| D-82 | `GameSummary` | Gains optional **`roundId`** and **`board`**, so home cards can link "All boards of this round →" and round grids show "Board N". | One summary type for every grid. |
| D-83 | Round page | `/round/:roundId`: event name, round name, status, "N boards · N live · N finished", link to the Lichess broadcast, grid of live mini boards labelled by board, skeletons, 404 state. The game page links back to its round. | KB 09 Event/Round page, without standings (need Postgres + all rounds). |

## 2026-11-27 — Phase 2 part 1 (Lichess Broadcast source)

The owner hasn't picked Redis/Postgres hosting yet; this chunk needs neither (it uses the existing store), so it went first.

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-73 | Broadcast design | Poll `/api/broadcast/top` every **60 s**; follow ongoing rounds with **tier ≥ 4** (`LICHESS_BROADCAST_MIN_TIER`), best tier first, max **2** (`LICHESS_BROADCAST_MAX_ROUNDS`); one `/api/stream/broadcast/round/{id}.pgn` stream per round, supervised like TV; a round that stops being ongoing is closed and its home slot cleared. | Verified API: the stream replays all games on connect, so no snapshot fetch. |
| D-74 | Ids | Game `bcast-<chapterId>`, round `bcast-r-<roundId>`, event `bcast-t-<tourId>`; player `fide-<fideId>`, else `name-<slug>`. | Stable across reconnects; FIDE id is the natural player key for Phase 2 normalization. |
| D-75 | Clocks of games joined mid-think | Fetch the round JSON once per connection; its `thinkTime` back-dates `clocks.updatedAt` (new optional `GameSnapshot.clocksAt`) on the **first** sighting only. Federations also come from the round JSON. | Otherwise a player who has been thinking for 8 minutes would show 8 minutes too much. |
| D-76 | Request spacing | `LichessClient` spaces the **start** of requests by **500 ms** (all sources share one client). | Burst at boot (~11 requests in 1 s) triggered 429s. |
| D-77 | Stream cap | `LichessClient` holds at most **8 open streams**; extra streams wait for a slot (abort-safe queue). TV keeps at most **5** game streams (was 8). | Verified: the ~11th concurrent stream gets 429, and each 429 pauses *all* Lichess requests for 60 s. |
| D-78 | Home order & featured board | Home lists **broadcast boards first**, then TV, then replay. Each followed round features its **lowest-numbered live board** (moves on when that game ends). | Tournaments are the product's core (KB 01). |
| D-79 | Recommendation | Add a personal **`LICHESS_TOKEN`** (no scopes) to `backend/.env` to get higher limits before following more rounds. | Owner action; never commit it. |

## 2026-11-27 — Phase 1 part 7 (Redis store)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-67 | Client & test double | **ioredis 5.11** (not 6) so it matches **ioredis-mock 8** (in-process Redis used by tests; peer `ioredis@^5`). No Redis install needed to test. | No local Redis (D-9); keep the mock faithful. Revisit when ioredis-mock supports v6. |
| D-68 | Fan-out across API instances | Each API instance `PSUBSCRIBE`s `live:*` and forwards to its own Socket.IO rooms (the existing bridge). **No `@socket.io/redis-adapter`/emitter.** | Already built and tested; every instance gets every message, which is fine at Phase 1–2 scale (KB 10 "pick one approach"). |
| D-69 | Leader lock | `SET worker:leader <uuid> NX PX 15000`, renewed every 5 s with a **compare-and-pexpire Lua script**; released with compare-and-delete on shutdown. Lock lost or Redis error during renewal → **step down and stop sources**. Sources (and the ingestor) are rebuilt on each election. | KB 06; never two leaders, never delete someone else's lock. |
| D-70 | Boot & errors | Boot **pings the store and exits 1 after 10 s** if unreachable; Redis connection errors are logged **once per outage** per connection (ioredis keeps retrying). | Fail fast (D-27) without log spam. |
| D-71 | Keys & prefix | KB 08 names (`game:{id}:state`, `featured`, `worker:leader`), JSON strings; optional **`REDIS_PREFIX`** applied to keys and channels. Finished games keep the 24 h TTL; a plain `setGame` clears it. | Share one managed Redis between environments/apps safely. |
| D-72 | Verification | Unit tests (store, pub/sub, leader) + an **API/worker split test**: separate bundles talking only through Redis, real HTTP + socket. Not yet run against a real Redis server. | No Redis available locally; first real run when hosting is chosen (Phase 2). |

## 2026-11-27 — Phase 1 part 6 (engine eval bar)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-61 | Engine licence (**owner decision**) | Use **Stockfish (GPL-3.0) as a separate, unmodified file** served at `/engine/`, talking to it only via UCI messages to a Web Worker. Ship its licence at `/engine/COPYING.txt`; credit + source links on the About page. Our own code keeps its licence. | Common practice for in-browser Stockfish; keeps the frontend permissive (same goal as D-14). *Not legal advice — re-check before a commercial launch.* |
| D-62 | Engine build (**owner decision**) | **stockfish.js 19 "lite, single-threaded"** (`stockfish-19-lite-single.js` + `.wasm`, ~1.9 MB). No COOP/COEP headers needed. | Fast to download, works everywhere; still far stronger than humans. Full build is ~95 MB; multi-threaded needs cross-origin isolation. |
| D-63 | Serving the engine | A small Vite plugin (`frontend/engine.plugin.ts`) serves the files from `node_modules/stockfish` in dev and **emits them as build assets** (`dist/engine/…`). Not committed to git, not bundled. | No binary in the repo; versioned by the npm pin. |
| D-64 | Loading | Off by default; switch in the game page's engine panel, persisted in `settings.engine`. When on, `EngineRunner` (React.lazy: engine client + chess.js) loads, and the Worker fetches the engine. **First load unchanged** (chess.js stays out of the main bundle). | KB 09 performance budget. |
| D-65 | Analysis | `go depth 18`, Hash 32 MB, one search at a time (`stop` → wait for `bestmove` → next position). Scores shown from **white's** view (`+0.34`, `#3`); bar uses Lichess's win-% curve; bounds lines ignored. Paused while the tab is hidden. Mate/stalemate positions are reported without searching. | KB 09 "Engine". |
| D-66 | Not done (yet) | Lichess cloud-eval shortcut; CSP (`worker-src 'self'`, `'wasm-unsafe-eval'`) — added with the CSP work in Phase 3. | Keep the chunk small. |

## 2026-11-27 — Phase 1 part 5 (keyboard, deep links, sounds)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-57 | Keyboard | `←`/`→` step, `Home`/`End` first/latest, `F` flip; ignored with Ctrl/Alt/Cmd or while typing in a field. Shown in the buttons' tooltips. | KB 09; doesn't clash with browser shortcuts. |
| D-58 | `?ply=` links | On first load the param wins (clamped; `?ply=999` = latest). Afterwards the URL follows the board with **history replace**; **no param while following live**. | Shareable positions without polluting history. |
| D-59 | Move sounds | **Synthesized with Web Audio** (move, capture, check, castle) — no audio files. Off by default; header toggle (speaker icon) persisted in `localStorage` key `settings`. Played on a single forward step (live move or "next"). | No asset licensing or download; browsers need a user gesture, so the toggle click unlocks audio. |
| D-60 | Jump-to-live pill | Floats over the bottom of the board (not below the controls). | Avoids layout shift when stepping back. |

## 2026-11-27 — Phase 1 part 4 (game page)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-51 | Game state on the client | **Zustand store** (`gameStore.ts`, one game at a time) wrapping **pure functions** in `liveGame.ts` (`applyMove`, `applyEnd`, `nextViewPly`, `clocksAt`, `moveRows`, …). TanStack Query only fetches the REST snapshot. | Pure logic is unit-tested without React; components subscribe to slices, so a move re-renders only board, clocks and move list. |
| D-52 | Missed moves | Refetch the snapshot (`cache: 'no-cache'`) when the subscribe **ack ply ≠ our ply**, or a move arrives **out of sequence** (gap). Duplicates are ignored. A snapshot **older than what we hold** (`updatedAt`) is not loaded. | Self-healing without sequence buffers; never rolls back live moves. |
| D-53 | Clocks when browsing history | At the live ply: live clocks (side to move counts down). At an earlier ply: each side's time after its last move up to that ply, **frozen**. | Matches what players had on the board at that moment. |
| D-54 | Animation | 200 ms piece animation for **single steps only**; jumps and `prefers-reduced-motion` redraw without animation. Check = red glow on the king (from SAN `+`/`#`). | KB 09 board rules. |
| D-55 | Layout | Desktop: board column (width = viewport height − header/bars, 20–44 rem) + side panel (source, status, players, result, move list, Lichess link). Mobile: board full-width, controls, then a scrollable move list (vertical, max 15 rem) — not a horizontal strip. | Simpler; revisit in the Phase 3 mobile pass. |
| D-56 | Page title | React 19 `<title>` in the page component (`White vs Black · LiveBoard`). | No helmet library needed. |

## 2026-11-27 — Phase 1 part 3 (frontend home grid)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-44 | Client-side validation | REST/socket payloads are **typed, not Zod-validated**, in the browser | The backend validates everything it stores; Zod would add ~25 KB gzip to the first load (budget 200 KB; now 149 KB). |
| D-45 | Libraries | **react-chessboard 5.12** (options-object API: `<Chessboard options={{ position, allowDragging: false, … }} />`), **TanStack Query 5**, **socket.io-client 4.8** (WebSocket transport only). Zustand deferred to the game page. | Home state is a single list that TanStack Query holds; `home:update` writes it with `setQueryData`. |
| D-46 | Home updates on the client | `GET /api/live` for first paint, then each `home:update` **replaces** the cached list; on socket **reconnect** the list is refetched. | `home:update` always carries the full list (D-33); refetch covers updates missed while disconnected. |
| D-47 | Clock ticking | **One shared 100 ms ticker** (`useSyncExternalStore`), subscribed only by running clocks. No client/server skew correction yet (server doesn't send its time). | One timer for many boards; skew correction comes with the game page if needed. |
| D-48 | Reconnecting banner | Thin "Reconnecting to live updates…" bar under the header when the socket is down (pulled forward from the D-19 list); grid skeletons match the card shape. | KB 09: never silently show stale data. |
| D-49 | Lichess promotions | The game stream's `lm` **omits the promotion piece** (`a7a8`); the parser reads the promoted piece from Lichess's FEN. | Found in live testing: promotions made the stream reconnect forever. |
| D-50 | Board look | Muted green/cream squares from CSS tokens (`--board-light/dark`), last move = yellow tint **plus inset outline** (not colour alone). | Calm look in both themes; accessibility rule in KB 09. |

## 2026-11-26 — Phase 1 part 2 (Lichess TV source)

Verified against the live Lichess API before implementing; samples saved in `backend/fixtures/lichess/`.

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-37 | TV design (**changes D-11's mechanism, not its scope**) | **Poll `GET /api/tv/channels` every 15 s** to learn each channel's game, and follow each featured game with **`GET /api/stream/game/{id}`** (one stream per distinct game, ≤ 8 kept open). TV `feed` endpoints are **not** used. | The TV feeds carry only FEN + last move, no move history; the game export lags live play by a few plies (anti-cheat). The game stream replays every position from move 1 with `lm` + clocks, then sends a final line with `status`/`winner` and closes. |
| D-38 | Move reconstruction | Replay each `lm` (UCI) with chess.js to get SAN, and **verify our board equals Lichess's FEN** after every move; on mismatch/illegal move, drop the connection and reconnect (stream replays from the start). | Guarantees the move list is consistent; recovers automatically. |
| D-39 | Reconnects & limits | Supervisor with **exponential backoff + jitter (1 s → 60 s)**, reset after a 30 s healthy run; **watchdog 3 min** on game streams; **after any 429 the client pauses all Lichess requests for 60 s**. | KB 03/06 rules. Watchdog is long because classical games can go minutes without a move. |
| D-40 | Ids & variants | Our game id `lichess-<lichessId>`, player id `lichess-<userId>`; **only standard chess** (other variants skipped). | chess.js has no Chess960/variant support. |
| D-41 | Home dedupe | If two slots feature the same game (e.g. Top rated = Blitz), the home list shows it **once** (first slot wins). | Avoid duplicate cards. |
| D-42 | Config | `LICHESS_TV_ENABLED` (default on, off in tests), `LICHESS_TV_CHANNELS` (default `best,blitz,rapid,classical`), `LICHESS_BASE_URL`, `LICHESS_CONTACT` (appended to the User-Agent `LiveBoard/0.1 (+contact)`). | — |
| D-43 | Clock precision | Lichess game streams report clocks in **whole seconds**; we store ms but they tick in 1 s steps until the next move. | Source limitation; acceptable. |

## 2026-11-26 — Phase 1 part 1 (backend live pipeline)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-30 | PGN parsing | **Own movetext tokenizer** (comments, variations, NAGs, `[%clk]`) + **chess.js `move()`** to replay and validate. Returns the legal prefix + an `error` instead of throwing. | `chess.js` `getComments()` keys comments by FEN, which breaks on repeated positions; we need per-ply clocks and graceful handling of bad broadcast data. |
| D-31 | Adapter contract | Sources push **full `GameSnapshot`s** into an `Ingestor` (`ingest`, `setFeatured(slot, entry)`), not deltas | One pure reducer (`reduceGame`) owns diffing (`none`/`append`/`reset`), clocks and event generation for every source. |
| D-32 | Bus message format | `{ event, payload }` where `event` is the Socket.IO event name; channels `live:game:{id}`, `live:home` | The API bridge forwards to rooms without knowing each event's shape. |
| D-33 | Home updates | `home:update` carries the **full featured list**, throttled to **≤ 1/s** (leading + trailing) | Few featured games in Phase 1; one simple message type. |
| D-34 | Replay source | Plays `backend/fixtures/*.pgn` (Opera Game, Immortal Game) at `REPLAY_INTERVAL_MS` (default 3 s) with **simulated clocks** (10 min + 5 s), then restarts under a **new id** (`replay-<slug>-<cycle>`). On by default except in production (`REPLAY_ENABLED`). | Realistic "featured game switches" behaviour, like Lichess TV. |
| D-35 | FEN en-passant field | We keep chess.js output: en-passant square **only when a capture is legal** | Modern convention; equality checks must compare our own generated FENs, not source FENs verbatim. |
| D-36 | Socket test | One small **socket integration test** (real server + socket.io-client) added despite D-20 | The bus→room bridge is the riskiest Phase 1 code and cheap to test. |

## 2026-11-26 — Phase 0 implementation decisions (made while scaffolding)

| # | Topic | Decision | Why |
|---|-------|----------|-----|
| D-22 | TypeScript version | **6.0.3**, not 7.0 | typescript-eslint 8.74 supports only `<6.1`. Revisit when it supports TS 7 (the native compiler). |
| D-23 | Backend dev runner | **Node's native TypeScript** (`node --watch src/main.ts`), no `tsx` | Node 26 strips types natively; one fewer dependency. Needs erasable-only syntax (`erasableSyntaxOnly`: no enums, namespaces or parameter properties). |
| D-24 | Import style | Relative imports use **`.ts` extensions**; `tsc` rewrites them to `.js` on build (`rewriteRelativeImportExtensions`) | Same source runs natively in Node and builds with tsc. |
| D-25 | Consuming `shared/` | Custom export condition **`@chess/source`** → `src/*.ts` (used by Vite, Vitest, Node dev, tsc typecheck); default → built `dist/` (used by `backend` build/production) | No shared build needed during dev; production uses compiled JS. `tsconfig.build.json` clears `customConditions`. |
| D-26 | `REDIS_URL` set before Redis store exists | Backend **fails at boot** with a clear message instead of silently using memory | A silent fallback would break a multi-process deployment. Redis store is a Phase 1 task. |
| D-27 | Env loading | `node --env-file-if-exists=.env` (no `dotenv` package); Zod validates and **exits 1** on bad config | Fail fast; fewer deps. |
| D-28 | Tooling versions | pnpm 12.23, Fastify 5.12, React 19.3, React Router 8.5 (data router), Vite 8, Vitest 5, Tailwind 4.3, Zod 4.6, ESLint 10 flat config. All pinned exactly (`-E`). | Current stable as of 2026-11-26. |
| D-29 | `shared` tree-shaking | `"sideEffects": false` in `shared/package.json` | Frontend importing a constant was pulling in all Zod schemas (127 → 102 KB gzip). |

## 2026-11-26 — Kick-off decisions (before writing code)

### Repository & tooling
| # | Topic | Decision | Notes |
|---|-------|----------|-------|
| D-1 | Repo layout | **`frontend/` + `backend/` + `shared/`** at the repo root, as pnpm workspaces | Replaces the earlier `apps/web`, `apps/server`, `packages/shared` plan. `shared/` holds TS types + Zod schemas used by both sides. |
| D-2 | Language | **TypeScript, `strict: true`** on all three packages | |
| D-3 | Package manager | **pnpm** workspaces | Installed globally via `npm i -g pnpm` (v12.23.0) on 2026-11-26. |
| D-4 | Node version | **Node 26** (current LTS; installed on dev machine: v26.13.0) | Pin in `.nvmrc` + `engines`. |
| D-5 | Git / CI | `git init` locally + **GitHub Actions** CI (lint, typecheck, test) | Pushing to a remote is up to the owner. |

### Backend
| # | Topic | Decision | Notes |
|---|-------|----------|-------|
| D-6 | HTTP framework | **Fastify** | Socket.IO attached to Fastify's HTTP server. |
| D-7 | Redis in development | **Pluggable store/pub-sub with an in-memory implementation** used when `REDIS_URL` is unset | No Homebrew/Docker on the dev machine. Real Redis is used in production and whenever `REDIS_URL` is set. In-memory mode implies a single process (`ROLE=all`), no leader lock, no BullMQ. |
| D-8 | Postgres timing | **Not in Phase 1.** Prisma + Postgres arrive in Phase 2 (tournaments, history, search) | Phase 1 state lives only in the store (memory/Redis). |
| D-9 | Local infra | **No Docker** locally (not installed). Homebrew also not installed. | When real Redis/Postgres are needed: either install Homebrew → `brew install redis postgresql@16`, or use managed services (Upstash / Neon). Decide at start of Phase 2. |
| D-10 | Lichess token | **Start without a token** (public endpoints, lower limits) | Add `LICHESS_TOKEN` to `backend/.env` later; never commit it. |
| D-11 | TV sources (Phase 1) | **Main TV feed + Blitz, Rapid, Classical channels** (~4 upstream streams) | Keep the channel list in config so it can be changed without code edits. |

### Frontend
| # | Topic | Decision | Notes |
|---|-------|----------|-------|
| D-12 | Framework | **Vite + React SPA** (not Next.js) | OG images can still be generated by the backend later. Revisit only if SEO becomes a priority. |
| D-13 | Styling | **Tailwind CSS v4** + CSS variables for theme tokens | |
| D-14 | Board library | **react-chessboard (MIT)** wrapped in our own `<Board>` | chessground rejected because GPL-3.0 would force the frontend to be GPL. |
| D-15 | Theme | **Follow system** (`prefers-color-scheme`) **+ manual light/dark toggle** stored in `localStorage` | |
| D-16 | Branding | **Placeholder name** kept in one config constant (`APP_NAME`) | Easy rename later; also used in the Lichess `User-Agent`. |
| D-17 | Phase 1 home page | **Grid of featured TV games** (+ replay games in dev) as live mini boards → click opens `/game/:id` | Becomes the "Live now" section in Phase 2. |

### Scope & process
| # | Topic | Decision | Notes |
|---|-------|----------|-------|
| D-18 | First deliverable | **Phase 0 + Phase 1**: scaffold, then one live game end-to-end (replay adapter + Lichess TV) | See [13-roadmap](13-roadmap.md). |
| D-19 | Phase 1 extras | Pulled forward into Phase 1: **keyboard shortcuts + `?ply=` deep links**, **reconnecting banner + skeletons**, **move sounds (off by default)**, **engine eval bar (Stockfish WASM, lazy-loaded)** | Engine was previously Phase 3. |
| D-20 | Testing in Phase 1 | **Vitest unit tests on domain logic** (PGN parsing, diffing, clock math, game store) | Integration tests + Playwright E2E come in Phase 3. |
| D-21 | Working style | **Step by step**: build in small chunks (scaffold → backend → frontend) and **pause for owner review after each chunk** | |
