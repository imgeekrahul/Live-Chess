# Live Chess Viewer — Knowledge Base

A clean, focused website where people come to **watch live chess games** (top tournaments, featured games, popular players) — without the clutter of a full chess platform.

**Stack:** React + Vite + Tailwind v4 (`frontend/`) · Node.js 26 + Fastify (`backend/`) · shared TS types/Zod (`shared/`) · TypeScript strict · pnpm workspaces · Socket.IO for real-time · Redis for hot state (in-memory fallback in dev) · PostgreSQL from Phase 2.

> **Decisions taken on 2026-11-26 are recorded in [15-decisions](15-decisions.md). Where they conflict with older text, the decision log wins.**

## How to use this knowledge base

Read in order the first time. After that, each file stands alone as a reference.

| # | File | What it answers |
|---|------|-----------------|
| 01 | [Product scope](01-product-scope.md) | What we build, what we deliberately leave out, MVP feature list, pages |
| 02 | [Chess domain basics](02-chess-domain.md) | FEN, PGN, SAN/UCI, clocks, results — the vocabulary the code uses |
| 03 | [Live data sources](03-data-sources.md) | Where live games actually come from (Lichess API, broadcasts, DGT boards) and legal notes |
| 04 | [Architecture](04-architecture.md) | System diagram, data flow from source → browser, component responsibilities |
| 05 | [Tech stack](05-tech-stack.md) | Every library we use, and why |
| 06 | [Backend (Node.js)](06-backend.md) | Ingestion workers, game state, REST + WebSocket server |
| 07 | [API contract](07-api-contract.md) | REST endpoints and WebSocket events, with payload shapes |
| 08 | [Data model](08-data-model.md) | Database tables, Redis keys |
| 09 | [Frontend (React)](09-frontend.md) | Pages, components, state, the board, UX rules |
| 10 | [Real-time & scaling](10-realtime-scaling.md) | Fan-out to thousands of viewers, reconnects, caching |
| 11 | [DevOps & quality](11-devops-quality.md) | Repo layout, environments, Docker, CI, testing, monitoring |
| 12 | [Security & legal](12-security-legal.md) | Rate limits, abuse, data licensing, privacy |
| 13 | [Roadmap](13-roadmap.md) | Phased build plan with milestones and checklists |
| 14 | [Glossary](14-glossary.md) | Chess and technical terms |
| 15 | [Decision log](15-decisions.md) | Dated decisions taken with the product owner (read this first when resuming work) |
| 16 | [Design](16-design.md) | Approved design board: look, viewer screens, admin screens, data per screen |
| 17 | [Hosting costs](17-hosting-costs.md) | Minimum launch cost: Vercel vs AWS vs GCP, plus domain |

## One-paragraph summary

A **Node.js ingestion service** subscribes to live game feeds (primarily the free Lichess API: official tournament broadcasts and Lichess TV). Every new move is normalized into a common `GameState` (FEN, last move, clocks, result), saved to **Redis** (hot state) and **PostgreSQL** (history), and published on a Redis channel. A **Socket.IO server** pushes those moves to every browser watching that game. The **React app** shows a home page of live events, an event page with all boards, and a single-game page with a large board, move list, clocks, and an optional engine evaluation bar computed in the viewer's browser with Stockfish (WASM).

## Current status (2026-11-26)

- Knowledge base complete; decisions recorded in [15](15-decisions.md).
- **Phase 0 scaffolding done** (2026-11-26): `shared/`, `backend/`, `frontend/` workspaces, CI, 25 unit tests passing. See the root `README.md` for how to run.
- **Phase 1 part 1 done** (2026-11-26): backend live pipeline — PGN parsing, diff/reducer, replay source, ingestor, `/api/live`, `/api/games/:id`, Socket.IO `/live`. 86 tests passing.
- **Phase 1 part 2 done** (2026-11-26): Lichess TV source (verified live). 104 tests passing.
- **Phase 1 part 3 done** (2026-11-27): frontend home grid of live mini boards (TanStack Query + socket `home:update`), reconnecting banner, skeletons; Lichess promotion fix. 112 tests passing.
- **Phase 1 part 4 done** (2026-11-27): game page — board, player bars, clocks (frozen in history), move list, navigation, follow-live, flip, gap recovery. 126 tests passing.
- **Phase 1 part 5 done** (2026-11-27): keyboard shortcuts, `?ply=` deep links, synthesized move sounds (off by default). 132 tests passing.
- **Phase 1 part 6 done** (2026-11-27): Stockfish 19 lite eval bar + best line (off by default, lazy-loaded, GPL file served separately). 140 tests passing.
- **Phase 1 part 7 done** (2026-11-27): Redis store/pub-sub + worker leader lock; `ROLE=api`/`ROLE=worker` split works over Redis (tested with ioredis-mock). 156 tests passing. **Phase 1 complete.**
- **Phase 2 part 1 done** (2026-11-27): Lichess Broadcast source — follows the 2 best ongoing rounds, top board of each on the home page; request spacing + stream cap after hitting real Lichess limits. 169 tests passing.
- **Phase 2 part 2 done** (2026-11-27): live round page — every board of a broadcast round, batched `round:board` updates, links from home and game pages. 181 tests passing.
- **Design approved + revamp chunk 1 done** (2026-11-27): design spec in [16](16-design.md); backend API for matches, standings and the admin area (D-84..D-93). 205 tests passing.
- **Revamp chunk 2 done** (2026-11-27): viewer frontend in the new design — matches list, match boards with round tabs, board page with player cards + standings; light/dark, phone width (D-94..D-96). 210 tests passing.
- **Revamp chunk 3 done** (2026-11-27): admin UI — sign-in, live matches with switches/feature star, match settings with per-board visibility and featured board (D-97, D-98). Verified end to end in Chrome. 215 tests passing. **Revamp complete.**
- **Deployment prep done** (2026-11-27): `vercel.json` (services + daemon), `Dockerfile.worker`, Vercel API entry; Vercel project `liveboard` created; `vercel build` passes for web + api (D-99).
- Next: provision Redis, set env vars, first production deploy — needs owner approval.

## Design principles

1. **Watching first.** Every screen exists to help someone find and follow a live game. Anything else is out of scope until proven useful.
2. **Fast and calm.** First board visible in under 1.5 s; no pop-ups, no ads in the board area, no auto-playing video.
3. **Real-time is the product.** A move should appear on viewers' screens within ~1 s of reaching our server.
4. **Source-agnostic core.** All feeds are converted into one internal format, so adding a new source never touches the frontend.
5. **Mobile is a first-class citizen.** Most casual viewers are on phones.
