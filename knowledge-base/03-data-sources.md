# 03 — Live Data Sources

**The single most important question for this product: where do live moves come from?** We are a *viewer*, not a playing platform, so we consume feeds from others.

> ⚠️ API details below were accurate at time of writing. Always re-check the official docs (https://lichess.org/api) before implementing, and respect each provider's terms.

## Option overview

| Source | What you get | Real-time? | Cost | Recommendation |
|--------|--------------|-----------|------|----------------|
| **Lichess Broadcasts API** | Official OTB tournaments (elite events, national championships, opens), PGN with clocks | ✅ Streaming PGN | Free | **Primary source for tournaments** |
| **Lichess TV API** | Top-rated live online games per category (blitz, rapid, bullet, etc.) | ✅ NDJSON stream | Free | **Primary source for "featured games"** |
| **Lichess game/user streams** | Moves of a specific game, or games of a list of users | ✅ | Free | Follow specific online players |
| **Chess.com Published-Data API** | Player profiles, archived games, *daily* (correspondence) games | ❌ Not live for live games | Free | Only for profiles/archives; **not** a live feed |
| **DGT LiveChess / electronic boards** | Direct feed from boards at a venue | ✅ | Hardware + partnership | Phase 3, if partnering with organizers |
| **Organizer PGN URLs** | Many events publish a PGN file updated every N seconds | ⚠️ Polling | Free | Fallback: poll every 5–10 s |
| **Paid data partners** (e.g. federation/organizer deals) | Licensed elite-event data | ✅ | Paid | Only if a specific event requires it |

**Do not scrape chess.com or any website** — it violates terms, is fragile, and will get IPs blocked.

## 1. Lichess Broadcasts (tournaments)

Lichess relays official over-the-board events. Structure: **Broadcast (tournament) → Rounds → Games (chapters)**.

Key endpoints (base `https://lichess.org`):

| Purpose | Endpoint |
|---------|----------|
| List official broadcasts (ongoing, upcoming, recent) | `GET /api/broadcast` (NDJSON) and `GET /api/broadcast/top` (JSON, paginated) |
| Get one tournament + its rounds | `GET /api/broadcast/{broadcastTournamentId}` |
| Get one round + its games | `GET /api/broadcast/{slug}/{slug}/{broadcastRoundId}` |
| Export round PGN (snapshot) | `GET /api/broadcast/round/{broadcastRoundId}.pgn` |
| **Stream round PGN live** | `GET /api/stream/broadcast/round/{broadcastRoundId}.pgn` — keeps the connection open and sends the updated PGN of a game whenever it changes |

Implementation notes (**verified against the live API 2026-11-27**; samples in `backend/fixtures/lichess/broadcast-*`):
- `GET /api/broadcast/top?page=1` → `{ active: [{ tour: { id, name, slug, tier (3–5), dates, … }, round: { id, name, slug, ongoing?, startsAt } }], upcoming, past }`. `ongoing: true` only while a round is being played (absent between rounds).
- `GET /api/broadcast/-/-/{roundId}` (slugs can be `-`) → `{ round, tour, games: [{ id, name, fen, players: [{ name, title, rating, fideId, fed, clock (centiseconds) }×2], lastMove, thinkTime (seconds since last move), status }] }`.
- **The round stream sends every game's full PGN on connect**, then the full PGN of one game each time it changes — no separate snapshot needed. Games are separated by `\n\n\n`.
- PGN tags: `Event`, `Site` and **`GameURL`** (both end in the 8-char chapter id = our game identity), `Round "2.4"` (board 4), `White/Black`, `WhiteElo`, `WhiteTitle`, `WhiteFideId`, `Variant`, `BroadcastName`, `BroadcastURL`. No federation in PGN (use the round JSON `fed`).
- `[%clk]` comments → clocks. For a game joined mid-think, back-date the clock start by `thinkTime` (D-75).
- **Limits (anonymous):** opening ~8–11 streams from one IP got HTTP 429 on the last one (the exact rule is unclear — it seems to depend on recent requests too). We cap open streams at 8 across all Lichess sources, space request starts by 500 ms, and follow **2 rounds** by default (D-76, D-77). A personal token is expected to raise limits.

## 2. Lichess TV (featured online games)

| Purpose | Endpoint |
|---------|----------|
| Current TV game for each channel | `GET /api/tv/channels` |
| Stream the main featured game | `GET /api/tv/feed` (NDJSON) |
| Stream a specific channel | `GET /api/tv/{channel}/feed` |

**Phase 1 decision (D-11, mechanism revised by D-37):** show the **Top rated** (`best`), **Blitz, Rapid and Classical** channel games. Implementation polls `/api/tv/channels` and follows each game via `/api/stream/game/{id}` — see below.

> **Verified 2026-11-26:** the TV `feed` endpoints only carry FEN + last move (no history), so they are **not** used. `/api/tv/channels` returns `{ [channel]: { user, rating, gameId, color } }` for channels: best, bullet, blitz, rapid, classical, ultraBullet, chess960, crazyhouse, antichess, atomic, horde, kingOfTheHill, racingKings, threeCheck, bot, computer.

The TV feed emits two message types:
- `{"t":"featured","d":{ id, orientation, players:[...], fen }}` — a new game became featured.
- `{"t":"fen","d":{ fen, lm, wc, bc }}` — a move: new FEN, last move in UCI, white/black clock in seconds.

## 3. Lichess game & user streams

| Purpose | Endpoint |
|---------|----------|
| Stream moves of any ongoing game | `GET /api/stream/game/{id}` — **used for TV (D-37)**. Line 1: game info (`id`, `variant`, `speed`, `players.{white,black}.{user{id,name,title},rating}`). Then **every position from the start**: `{fen, lm?, wc, bc}` (clocks in seconds; first line has no `lm`; **`lm` has no promotion letter** — `a7a8`, read the piece from `fen`, D-49). When the game ends: a final info line with `status.name` (`mate`, `resign`, `draw`, `stalemate`, `outoftime`, `timeout`, `aborted`, …) and `winner`, then the stream closes. |
| Stream games started/finished by up to N users | `POST /api/stream/games-by-users` (body: comma-separated usernames) |
| Export a finished game | `GET /game/export/{gameId}` — for **ongoing** games the export **lags a few plies** behind live play (anti-cheat), so don't use it for live state. |
| Cloud engine eval for a position | `GET /api/cloud-eval?fen=...` (cached evals; may 404 for rare positions) |

## Lichess usage rules (summary — read the real docs)

- **One request/stream at a time per IP is the safe default**; if you get HTTP **429**, wait a full minute before retrying.
- Use a **personal API token** (`Authorization: Bearer ...`) for higher limits and identification; send a descriptive `User-Agent` naming your app and a contact URL.
- Streams are NDJSON: read line by line; empty lines are keep-alives.
- Lichess is non-profit and open-source; consider **attribution** ("Data from lichess.org") on every page that shows their data, and link back to the source game.
- Because of the "few connections" rule, **only our backend talks to Lichess**. Browsers never call Lichess directly — they talk to us. This is also what lets us serve 10,000 viewers from one upstream stream.

## 4. Chess.com Published-Data API

Base `https://api.chess.com/pub/...` — read-only, cached (data can be minutes to hours old).
- Useful: `player/{username}` (profile), `player/{username}/stats`, `player/{username}/games/archives`, `player/{username}/games/{YYYY}/{MM}`, titled players list.
- `player/{username}/games` returns **current daily (correspondence) games only** — not live blitz/rapid.
- **Conclusion:** usable for player profile enrichment and past games, **not** for live viewing.

## 5. Electronic boards & organizer feeds (later)

- Most OTB events use **DGT** boards; the organizer runs DGT LiveChess software which can push PGN to a URL or to Lichess Broadcast.
- Easiest integration path for organizers: ask them to relay to **Lichess Broadcast**, then we consume it — no extra work on our side.
- Direct integration: accept a PGN URL per round and **poll it** (5–10 s, with `If-None-Match`/`If-Modified-Since` to save bandwidth).

## The source adapter contract

Every source is wrapped in an adapter that outputs the same internal events (see [06-backend](06-backend.md)):

```ts
interface SourceAdapter {
  name: 'lichess-broadcast' | 'lichess-tv' | 'pgn-poll' | ...;
  start(): Promise<void>;
  stop(): Promise<void>;
  // emits:
  on('game:upsert', (meta: GameMeta) => void);       // new game / metadata change
  on('game:moves',  (u: MovesUpdate) => void);       // full move list for a game
  on('game:end',    (r: GameResult) => void);
}
```

Adding a new provider = writing one adapter. Nothing downstream changes.
