# 16 — Design (approved 2026-11-27)

**Design board:** https://claude.ai/artifact/2ncHpQAVZLBUTLBgV3ZCZp (private to the owner until shared). Five clickable screens; this file is the written spec the code follows. When the board and this file disagree, this file wins (and the board should be updated).

## Look

| Token | Value | Use |
|-------|-------|-----|
| `bg` | `#F4F5F7` | Page background |
| `surface` | `#FFFFFF` | Cards, rows, tables |
| `border` | `#E3E6EB` | 1 px borders, row dividers |
| `text` | `#101418` | Body text, dark buttons, active pills |
| `muted` | `#5B6472` | Secondary text (≥ 4.5:1 on white) |
| `accent` | `#1F4FD8` (hover `#163BA6`, tint `#EEF2FD`) | Links, titles (GM/IM), switches on, selected move |
| `live` | `#D92D20` (text `#B42318`, tint `#FDECEA`) | LIVE badges and dots only, low-time clocks |
| `star` | `#B54708` | Featured star in admin |
| Board light / dark | `#E9EDF3` / `#8FA3BF` | Squares |
| Last move light / dark | `#E3E6A6` / `#B9C27A` | Highlight (plus outline in code, KB 09 a11y) |
| Admin sidebar | `#101418`, items `#2A3038` | Admin only |

- **Type:** Inter (body, 15 px base), **Space Grotesk** (headings, big numbers). Clocks in the system monospace.
- **Shape:** radius 14 px cards, 10–12 px controls, 999 px pills. Max content width 1200 px, 24 px side padding.
- **Rules:** red means live, nothing else. One blue accent. No gradients, no emoji. Controls ≥ 44 px. Every page works at phone width (rows wrap, tables scroll in their box).
- **Dark mode:** same structure; tokens to be defined in code (not drawn on the board yet).

## Viewer flow

### 1. Live matches (`/`)
A **list, no boards**.
- Header: "LIVE NOW" eyebrow (red dot), H1 "Matches being played right now", summary "N tournaments · N boards live".
- Filter chips: All · Elite · Opens · Team · Youth (category set by admin).
- **Tournaments** list, one row per match: LIVE badge · "Round 2 of 9" · category pill · name (Space Grotesk 21 px) · meta line (format · location · time control) · top players · big "N boards live" number · chevron. Whole row is a link → screen 2.
- **Online · featured games**: one row for Lichess TV ("4 games live") → its boards.
- **Starting soon**: time, date, name, round, "Remind me" (later).
- Footer: "Live data via lichess.org", About.
- Only matches the admin has switched **on** appear.

### 2. All boards of a match (`/match/:eventId`, optional `?round=`)
- Breadcrumb: Live matches / Event.
- H1 event name, meta line; stat tiles: boards · live · finished.
- **Round tabs** (all rounds of the event; the live one marked "· Live").
- Size toggle: Large (min 340 px cards) / Compact (240 px).
- Grid of board cards: "Board N" + LIVE · move N, black player bar (title, name, rating, clock), board, white player bar. Card → screen 3. Hidden boards (admin) are not shown.

### 3. Board, players & standings (`/game/:gameId`)
- Breadcrumb: Live matches / Event · Round / Board N.
- Left: player bar (black), large board, player bar (white), controls (first, previous, next, latest, flip). Running clock = dark pill; < 1 min = red.
- Right: tabs **Players** | **Moves**.
  - Players: one card per side — avatar initials, side, title + name, FIDE rating, federation, event score, standing, "FIDE profile · ID …".
  - Moves: numbered pairs, current move filled blue.
- Below: **Standings** table (#, player, fed, rating, played, points), both players highlighted, note "after round N".
- Engine eval, sounds, keyboard, `?ply=` (D-57..66) stay; their controls move into this layout.

## Admin (`/admin`)

Dark sidebar (Live matches · Home page order · Sources · Admins), worker status box ("Worker online · Lichess: 6 of 8 streams open").

### A1. Live matches
- H1 + "Everything the worker found. Turn a match on to show it on the site; changes are live within a second." + "View site".
- Tiles: On the site · Hidden · Featured on home.
- Search, filter All / On site / Hidden.
- Table: Match (name, status · round) · Source · Tier · Boards · **Show on site** switch · **Feature** star (featuring also switches it on; one featured at a time) · Settings → A2.

### A2. Match settings
- Breadcrumb, H1, "Show on site" switch.
- "How it appears": display name (blank = Lichess name), category (Elite/Open/Team/Youth), position in list, live preview of the row.
- "Boards": per board — players, **Featured** radio, visibility switch.
- Cancel / Save changes.

## Data each screen needs → API (chunk 1, see [07](07-api-contract.md))

| Screen | Endpoint |
|--------|----------|
| 1 | `GET /api/matches` (visible only, ordered; counts) |
| 2 | `GET /api/matches/:eventId` (event info, rounds, current round) + `GET /api/rounds/:roundId` + `round:board` socket |
| 3 | `GET /api/games/:id` + game socket + `GET /api/matches/:eventId/standings` |
| A1 | `GET /api/admin/matches`, `PATCH /api/admin/matches/:eventId` |
| A2 | same + per-board fields |

Standings come from Lichess `GET /broadcast/{tourId}/players` (verified 2026-11-27: `name, title, rating, fideId, fed, played, score, performances, rank`; not under `/api`, so treat as less stable and cache it).
