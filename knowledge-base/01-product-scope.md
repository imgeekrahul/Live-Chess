# 01 — Product Scope

## Problem

Chess.com and similar sites bundle playing, puzzles, lessons, news, forums, clubs, shop, streaming, ads and social features into one interface. Someone who only wants to **follow the Candidates round right now** has to dig through menus and banners.

## Who it's for

| Persona | Need |
|---------|------|
| **Casual fan** | "Is anything big happening? Let me watch Magnus' game." Opens on phone, wants one tap to a live board. |
| **Club player / enthusiast** | Follows a whole tournament round, flips between boards, wants engine eval and clocks. |
| **Coach / streamer** | Needs a clean, embeddable board and shareable links to a game at a specific move. |

## Keep vs. drop (compared to chess.com)

| Keep (core) | Drop (out of scope) |
|-------------|---------------------|
| Live tournament broadcasts | Playing games against people/bots |
| Featured / top live games | Puzzles, lessons, courses |
| Single-game viewer: board, moves, clocks, players | Forums, clubs, blogs, friends, messaging |
| Engine evaluation bar (optional toggle) | Shop, memberships, paywalls |
| Search: players and events | Achievements, badges, leaderboards for site users |
| Replay finished games of an event | Video streaming (link out to official streams instead) |
| Share link / embed a board | Heavy ads, pop-ups, newsletter modals |

**Rule of thumb:** if a feature doesn't help someone *find* or *follow* a game, it waits.

## MVP feature list

### Must have (v1)
- **Home page** — "Live now" list of events and featured games, each with a mini live board.
- **Event page** — tournament name, round selector, grid of all boards in the round (mini boards updating live), standings if available.
- **Game page** — large board, player names/ratings/flags, both clocks counting down, move list (SAN), result, navigation (first / prev / next / last / jump to live), board flip.
- **Real-time updates** via WebSocket; auto-reconnect.
- **Replay** of finished games from the same page.
- **Responsive** layout (phone, tablet, desktop), light and dark theme.
- **Shareable URLs**: `/game/:id?ply=34` opens at move 34.

### Should have (v1.1)
- Engine evaluation bar + best line (Stockfish in a Web Worker, viewer's device).
- Search by player or event.
- "Follow" a player (stored in localStorage, no login needed) → highlights their games on home.
- Download PGN.
- Keyboard shortcuts (← → Home End F).

### Could have (later)
- User accounts (only to sync follows across devices).
- Push/browser notifications when a followed player starts a game.
- Embeddable board widget (`<iframe>`).
- Multi-board "watch up to 4 games" view.
- Opening name display (ECO) and opening explorer link.
- Chat / reactions (high moderation cost — think twice).

## Pages / routes

| Route | Page | Content |
|-------|------|---------|
| `/` | Home | Live events, featured games, upcoming events |
| `/events` | Events list | Live / upcoming / finished, filterable |
| `/event/:eventId` | Event | Rounds, boards grid, standings |
| `/event/:eventId/round/:roundId` | Round | Same as event page, specific round |
| `/game/:gameId` | Game viewer | Board, moves, clocks, eval |
| `/player/:playerId` | Player | Current live game (if any), recent games |
| `/search?q=` | Search | Players and events |
| `/embed/game/:gameId` | Embed | Board only, no chrome |
| `/about` | About | Data sources and attribution |

## Success metrics

- Time to first board on home: **< 1.5 s** (p75, 4G mobile).
- Move latency source → viewer: **< 1 s** after our server receives it.
- Bounce rate on game page, average watch time per session.
- Concurrent viewers per game supported without degradation (target 10k on one instance with Redis fan-out; see [10](10-realtime-scaling.md)).
