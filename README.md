# LiveBoard (working name)

A calm, watch-only live chess site. Design docs and decisions live in [`knowledge-base/`](knowledge-base/README.md) — start with [`15-decisions.md`](knowledge-base/15-decisions.md).

## Requirements

- Node 26 (`.nvmrc`)
- pnpm 12 (`npm i -g pnpm`)
- No database needed for Phase 1: with `REDIS_URL` empty the backend uses an in-memory store. Set `REDIS_URL` (e.g. a managed Redis) to run `ROLE=api` and `ROLE=worker` as separate processes.

## Getting started

```bash
pnpm install
cp backend/.env.example backend/.env   # optional; defaults work
pnpm dev                               # backend :4000 + frontend :5173 (proxied)
```

Open http://localhost:5173.

## Workspaces

| Folder      | What                                                          |
| ----------- | ------------------------------------------------------------- |
| `frontend/` | React 19 + Vite + Tailwind v4 SPA                             |
| `backend/`  | Fastify API + ingestion worker (Node 26, runs `.ts` natively) |
| `shared/`   | Zod schemas and TS types shared by both                       |

## Scripts (root)

| Command                     | Does                                     |
| --------------------------- | ---------------------------------------- |
| `pnpm dev`                  | Run backend and frontend with hot reload |
| `pnpm build`                | Build shared → backend → frontend        |
| `pnpm test`                 | Vitest in every workspace                |
| `pnpm typecheck`            | `tsc --noEmit` in every workspace        |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                        |
