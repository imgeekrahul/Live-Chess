# 09 — Frontend (React)

## Folder layout

```
frontend/src/
├── app/               App.tsx, router.tsx, providers (QueryClient, Theme, Socket)
├── pages/             HomePage, EventsPage, EventPage, GamePage, PlayerPage, SearchPage, EmbedGamePage, NotFound
├── features/
│   ├── game/          GameViewer, MoveList, PlayerBar, Clock, GameControls, useLiveGame.ts, gameStore.ts
│   ├── board/         Board (wrapper around react-chessboard), MiniBoard, EvalBar
│   ├── engine/        stockfish.worker.ts, useEngine.ts
│   ├── events/        EventCard, RoundSelector, BoardsGrid, StandingsTable
│   └── search/        SearchBox, results
├── lib/               api.ts (fetch wrapper), socket.ts (singleton), chess.ts (helpers), time.ts
├── components/        Layout, Header, Footer, Skeleton, ErrorBoundary, Badge, Flag
└── styles/            tailwind.css, theme variables
```

## Phase 1 decisions (2026-11-26)

- **Home in Phase 1** = grid of featured Lichess TV games (+ replay games in dev) as live mini boards; click → `/game/:id` (D-17).
- **Theme**: follow `prefers-color-scheme`, manual light/dark toggle persisted in `localStorage` (D-15).
- **App name** is a placeholder in one constant `APP_NAME` (D-16).
- Phase 1 also ships: keyboard shortcuts + `?ply=`, reconnecting banner + skeletons, move sounds (off by default), engine eval bar (D-19).

### Revamp (2026-11-27, KB 16, D-94..D-96)
Admin (D-97): `app/AdminRoute.tsx` lazy-loads `pages/admin/AdminApp.tsx` (`AdminLoginPage`, `AdminMatchesPage` = A1, `AdminMatchPage` = A2); `features/admin/` (`adminApi`, `adminView` pure helpers, `useAdmin` with optimistic patch); `components/Switch`.
Pages: `MatchesPage` (screen 1), `MatchPage` (screen 2, round tabs, size toggle), `GamePage` (screen 3: board, Players/Moves tabs, standings). Features: `features/matches/` (`matchList.ts` pure helpers, `MatchRow`, `useMatches`/`useMatch`/`useStandings`), `features/match/BoardCard`, `features/players/` (`PlayerCard`, `StandingsTable`). Shared: `components/Breadcrumb`, `LiveBadge`, `LogoMark`. The sections below describe the pre-revamp build where they differ.

### Built so far (2026-11-27)
`lib/api.ts` (typed fetch + `ApiRequestError`), `lib/socket.ts` (singleton), `lib/ticker.ts` (shared clock tick), `lib/useConnectionStatus.ts`, `lib/chess.ts`; `features/board/MiniBoard.tsx` + `boardTheme.ts`; `features/game/Clock`, `PlayerName`, `StatusBadge`; `features/live/GameCard`, `useLiveFeatured`; `components/ConnectionBanner`. react-chessboard v5 uses a single `options` prop (D-45).
Round page (D-80..83): `features/round/` — `useLiveRound.ts` (REST + `round:board` merge), `roundBoards.ts` (pure merge/counts); `pages/RoundPage.tsx`.
Engine (D-61..66): `features/engine/` — `uci.ts` (parse/format), `stockfish.ts` (Worker client), `EngineRunner.tsx` (lazy), `pv.ts` (chess.js, lazy chunk), `EvalBar`, `EnginePanel`, `engineStore.ts`; `frontend/engine.plugin.ts` serves `/engine/*`.
Game page (D-51..56): `features/game/liveGame.ts` (pure logic), `gameStore.ts` (Zustand), `useLiveGame.ts`, `PlayerBar`, `MoveList`, `GameControls`; `features/board/Board.tsx`; `pages/GamePage.tsx`.

## Page layouts

### Home (`/`)
```
┌───────────────────────────── Header: logo · Events · Search ─────────────┐
│ LIVE NOW                                                                   │
│ ┌────────┐ ┌────────┐ ┌────────┐   Featured games: mini boards, updating  │
│ │ board  │ │ board  │ │ board  │   names, ratings, clocks                │
│ └────────┘ └────────┘ └────────┘                                           │
│ LIVE EVENTS   [Grand Tour 2026 · Round 5 · 6 games live]  →                │
│ UPCOMING      [Event · starts in 2 days]                                   │
└───────────────────────────────────────────────────────────────────────────┘
```

### Game page (`/game/:id`) — desktop
```
┌──────┬───────────────────────────┬──────────────────────────┐
│ eval │  ⏱ 1:12:05  GM Black 2790 │  Event · Round 5 · Bd 1  │
│ bar  │                           │  ┌────────────────────┐  │
│      │          BOARD            │  │ 1. e4    e5        │  │
│      │       (square, max)       │  │ 2. Nf3   Nc6       │  │
│      │                           │  │ 3. Bb5   ... (live)│  │
│      │  ⏱ 1:30:41  GM White 2850 │  └────────────────────┘  │
│      │  |◀  ◀  ▶  ▶|  ⟳ flip      │  Engine: +0.3 Bb5 a6 ... │
└──────┴───────────────────────────┴──────────────────────────┘
```
Mobile: board full-width at top, player bars above/below, controls under board, move list as a horizontal scrolling strip, engine line collapsible.

## Live game state (`useLiveGame`)

```ts
// features/game/useLiveGame.ts (sketch)
export function useLiveGame(gameId: string) {
  const { data: initial } = useQuery({ queryKey: ['game', gameId], queryFn: () => api.getGame(gameId) });
  const store = useGameStore();

  useEffect(() => { if (initial) store.load(initial); }, [initial]);

  useEffect(() => {
    const s = socket();
    const sub = () => s.emit('game:subscribe', { gameId }, (ack) => {
      if (ack.ply !== useGameStore.getState().ply) refetchAndLoad();
    });
    sub();
    s.on('connect', sub);                        // resubscribe after reconnect
    s.on('game:move', (m) => m.gameId === gameId && store.applyMove(m)); // applies or detects gap
    s.on('game:reset', (r) => r.gameId === gameId && store.load(r.state));
    s.on('game:end', (e) => e.gameId === gameId && store.end(e));
    return () => { s.emit('game:unsubscribe', { gameId }); s.off('connect', sub); /* off others */ };
  }, [gameId]);
}
```

Store fields: `moves[]`, `ply` (latest), `viewPly` (what the user is looking at), `followLive` (bool), `clocks`, `result`, `orientation`.

**"Follow live" rule:** if `viewPly === ply` when a move arrives, advance automatically. If the user stepped back to analyse, **don't jump** — show a "● Live — jump to latest" pill instead.

## Board component

- Wrap `react-chessboard` in our own `<Board fen lastMove orientation arrows />` so the library can be swapped.
- Viewer only → `arePiecesDraggable={false}` (or the equivalent option in the installed version).
- Highlight last move from/to squares; show check highlight on king.
- Animate moves (~200 ms); **no animation** when jumping many plies.
- Optional move sounds (move/capture/check), off by default, toggle in settings.
- `MiniBoard` for grids: smaller, no coordinates, no animation, memoized (`React.memo` keyed on `fen`) — a round can have 50+ boards updating.

## Clocks

```ts
display = side === turn && status === 'live'
  ? Math.max(0, clockMs - (Date.now() - Date.parse(clocks.updatedAt)))
  : clockMs;
```
- Tick with `requestAnimationFrame` or a 100–250 ms interval, only for the running clock.
- Correct for client/server clock skew: server sends its `now` in socket handshake / responses; store the offset.
- Format: `h:mm:ss` above 1 h, `m:ss` below, show tenths below 20 s; red below 10% of base time.

## Move list

- Grid of pairs (`1. e4 e5`). Clicking a move sets `viewPly`.
- Auto-scroll to latest when following live.
- Virtualize only if > 300 plies (rare).
- Keyboard: `←` prev, `→` next, `Home` start, `End` live, `f` flip.
- URL sync: `?ply=34` (replace history, don't push on every step).

## Engine (Stockfish WASM)

- Loaded **lazily** only when the user turns the eval on (it's several MB).
- Runs in a **Web Worker**; never on the main thread.
- On `viewPly` change: `stop`, then `position fen <fen>` → `go depth 18` (or `movetime 2000` on mobile).
- Parse `info depth .. score cp|mate .. pv ..`; show eval bar, numeric eval, best line (convert UCI PV to SAN with chess.js).
- Optional: try Lichess cloud eval for the position first via our backend proxy (instant for common positions).
- Pause analysis when the tab is hidden (`visibilitychange`) to save battery.

## UX rules (to stay "not messy")

- One primary action per screen. No sidebars full of unrelated content.
- No modal on first visit. No sign-up prompts. No auto-play video.
- Skeleton loaders that match final layout (avoid layout shift — board area always reserves a square).
- Show **attribution** ("Live data via lichess.org") subtly in footer and on game page.
- Clear status labels: `LIVE` (pulsing dot), `Finished 1-0`, `Starts in 2h 10m` (in user's local time zone).
- Empty states: "No live games right now — next event starts Friday 14:00".
- Connection indicator: small "Reconnecting…" banner when socket is down; never silently show stale data.

## Performance budget

| Metric | Target |
|--------|--------|
| JS on first load (gzip) | < 200 KB (engine loaded separately) |
| LCP (mobile 4G) | < 2.5 s |
| CLS | < 0.1 |
| Re-render on move | only board, move list, clocks — not the whole page |

Techniques: route-level code splitting (`React.lazy`), memoized mini boards, piece SVGs as a sprite/served from CDN with long cache, preconnect to API/WS origin.

## Accessibility

- Board: announce moves via an `aria-live="polite"` region ("White plays knight to f3, check").
- All controls keyboard reachable with visible focus.
- Colour contrast AA in both themes; don't rely only on colour for last-move highlights (add a subtle outline).
- Respect `prefers-reduced-motion` (disable piece animation).

## SEO & sharing

- Each event/game page gets a proper `<title>` and meta description ("Carlsen vs Caruana – Round 5 – Live").
- Open Graph image: generate a board image for a FEN server-side (e.g. small endpoint `/og/:gameId.png`) so shared links show the position.
- If SEO becomes important, move to **Next.js** (still React) for server rendering of event/game pages.
