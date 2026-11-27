# 07 — API Contract

Base URL: `/api`. JSON everywhere. Times are ISO-8601 UTC strings; durations in **milliseconds**. Types refer to [06-backend](06-backend.md#internal-domain-model). Put all request/response schemas in `shared/` as Zod schemas so both sides validate the same contract.

## REST endpoints

### Revamp endpoints (D-87, 2026-11-27) — built in revamp chunk 1
| Method | Path | Returns | Auth |
|--------|------|---------|------|
| GET | `/api/matches` | `{ matches: MatchSummary[] }` — matches the admin switched on, in admin order (featured first); per match: id (= event id), name, category, round, meta, top players, board counts | public |
| GET | `/api/matches/:eventId` | `{ match, rounds: [{ id, name, status, startsAt }], currentRoundId }` | public |
| GET | `/api/matches/:eventId/standings` | `{ players: [{ rank, name, title, rating, fideId, fed, played, score, performance }], updatedAt }` (Lichess `/broadcast/{tourId}/players`, cached 60 s) | public |
| POST | `/api/admin/login` | `{ password }` → sets `lb_admin` session cookie | — |
| POST | `/api/admin/logout` | clears the cookie | admin |
| GET | `/api/admin/session` | `{ ok: true }` or 401 | admin |
| GET | `/api/admin/matches` | every discovered match + its settings + whether it is streaming | admin |
| GET | `/api/admin/rounds/:roundId` | every board of a round, including hidden ones (D-98) | admin |
| PATCH | `/api/admin/matches/:eventId` | partial settings `{ visible, featured, displayName, category, order, hiddenBoards, featuredBoard }` → updated match | admin |

### Original plan

| Method | Path | Returns | Cache |
|--------|------|---------|-------|
| GET | `/api/live` | Home page payload: live events (with top boards) + featured games | 5 s |
| GET | `/api/events?status=live\|upcoming\|finished&page=` | Paginated event list | 30 s |
| GET | `/api/events/:eventId` | Event detail + rounds list | 30 s |
| GET | `/api/rounds/:roundId` | Round detail + all games (compact) + standings | 5 s |
| GET | `/api/games/:gameId` | Full `GameState` | 1 s / live from Redis |
| GET | `/api/games/:gameId/pgn` | `text/plain` PGN download | 5 s |
| GET | `/api/players/:playerId` | Profile + current live game id + recent games | 60 s |
| GET | `/api/search?q=&type=player\|event` | Search results (min 2 chars) | 60 s |
| GET | `/health`, `/ready` | Health checks | none |

### Examples

`GET /api/live`
```json
{
  "featured": [
    { "gameId": "g_123", "white": {"name":"A","rating":2850,"title":"GM"},
      "black": {"name":"B","rating":2790,"title":"GM"},
      "fen": "…", "lastMove": "e2e4", "clocks": {"whiteMs":5400000,"blackMs":5380000,"updatedAt":"…"},
      "status": "live", "eventName": "Grand Tour – Round 5" }
  ],
  "events": [
    { "id": "e_9", "name": "Grand Tour 2026", "status": "live",
      "currentRoundId": "r_45", "liveGames": 6, "topGames": ["g_123","g_124"] }
  ],
  "upcoming": [ { "id": "e_10", "name": "…", "startsAt": "2026-11-12T13:00:00Z" } ]
}
```

`GET /api/rounds/:roundId` — **as built (D-80, 2026-11-27)**, from the hot store; `standings`/`startsAt` come with Postgres:
```json
{
  "round": { "id": "bcast-r-e9QH1cVl", "eventId": "bcast-t-E3UBW87f",
             "eventName": "London Chess Classic 2026: Challengers", "name": "Round 2",
             "status": "live", "sourceUrl": "https://lichess.org/broadcast/…", "updatedAt": "…" },
  "games": [ { "gameId": "bcast-YimqDWX1", "board": 1, "roundId": "bcast-r-e9QH1cVl",
               "white": {…}, "black": {…}, "fen": "…", "lastMove": "g6f6", "clocks": {…},
               "status": "live", "result": "*", "ply": 84 } ]
}
```
Original sketch:
```json
{
  "id": "r_45", "eventId": "e_9", "name": "Round 5", "status": "live",
  "startsAt": "…",
  "games": [ { "gameId": "g_123", "board": 1, "white": {…}, "black": {…},
               "fen": "…", "lastMove": "g1f3", "clocks": {…}, "result": "*", "ply": 23 } ],
  "standings": [ { "player": {…}, "points": 3.5, "played": 4 } ]
}
```

Errors:
```json
{ "error": { "code": "GAME_NOT_FOUND", "message": "Game g_999 does not exist" } }
```
Status codes: 400 bad input, 404 not found, 429 rate limited, 500 server error, 503 not ready.

## WebSocket (Socket.IO)

Namespace: `/live`. No auth needed for viewing.

### Client → server

| Event | Payload | Ack | Purpose |
|-------|---------|-----|---------|
| `game:subscribe` | `{ gameId }` | `{ ok, ply }` | Join room `game:{id}`; `ply` lets client detect gaps |
| `game:unsubscribe` | `{ gameId }` | – | Leave room |
| `round:subscribe` | `{ roundId }` | `{ ok }` | Join `round:{id}` for the boards grid |
| `round:unsubscribe` | `{ roundId }` | – | |
| `home:subscribe` | `{}` | `{ ok }` | Updates for home page (featured switch, event goes live) |

Limit: max ~20 active subscriptions per socket (reject more → prevents abuse).

### Server → client

| Event | Room | Payload |
|-------|------|---------|
| `game:move` | `game:{id}` | `{ gameId, ply, san, uci, fen, clocks, at }` |
| `game:reset` | `game:{id}` | `{ gameId, state: GameState }` — move list changed; replace everything |
| `game:end` | `game:{id}` | `{ gameId, result, termination }` |
| `game:meta` | `game:{id}` | `{ gameId, white?, black?, status? }` — metadata change |
| `round:board` | `round:{id}` | **As built:** `{ roundId, boards: GameSummary[] }` — every board that changed in the last 500 ms (D-81) |
| `home:update` | `home` | `{ featured?, events? }` |
| `viewers` | `game:{id}` | `{ gameId, count }` — sent at most every 10 s |

### Client sequence rule (important)

```
on game:move(m):
  if m.ply === local.ply + 1 → apply
  else if m.ply <= local.ply → ignore (duplicate)
  else                        → gap: refetch GET /api/games/:id and replace state
on socket reconnect:
  re-emit all subscriptions; compare ack.ply with local.ply; refetch if different
```

## Versioning

- Prefix with `/api/v1` once there are external consumers (embed widget, partners).
- Additive changes only within a version; never rename fields in place.
