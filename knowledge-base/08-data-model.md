# 08 — Data Model

**PostgreSQL** = durable history. **Redis** = live state and messaging.

> **Phase 1 (D-8):** only the Redis keys/channels below are used, via the `Store`/`PubSub` interface (in-memory when `REDIS_URL` is unset). The Postgres tables are introduced in Phase 2.

## Entity relationships

```
Event 1───* Round 1───* Game *───1 Player (white)
                          │  *───1 Player (black)
                          └──1───* Move
Source mapping: every Event/Round/Game/Player row stores (source, sourceId) to map external ids → ours.
```

## PostgreSQL tables (Prisma-style)

```prisma
model Event {
  id          String   @id @default(cuid())
  source      String                    // 'lichess-broadcast'
  sourceId    String
  name        String
  slug        String   @unique
  description String?
  location    String?
  timeControl String?
  startsAt    DateTime?
  endsAt      DateTime?
  status      EventStatus @default(UPCOMING)   // UPCOMING | LIVE | FINISHED
  tier        Int      @default(0)            // for ranking on home page
  imageUrl    String?
  officialUrl String?
  rounds      Round[]
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  @@unique([source, sourceId])
  @@index([status, startsAt])
}

model Round {
  id        String   @id @default(cuid())
  eventId   String
  event     Event    @relation(fields: [eventId], references: [id])
  source    String
  sourceId  String
  name      String                         // "Round 5"
  number    Int?
  startsAt  DateTime?
  status    EventStatus @default(UPCOMING)
  games     Game[]
  @@unique([source, sourceId])
  @@index([eventId, number])
}

model Player {
  id         String  @id @default(cuid())
  name       String
  title      String?
  fideId     Int?    @unique
  federation String?
  lichessId  String? @unique
  ratingStd  Int?
  ratingRapid Int?
  ratingBlitz Int?
  photoUrl   String?
  whiteGames Game[]  @relation("white")
  blackGames Game[]  @relation("black")
  @@index([name])     // + pg_trgm GIN index for fuzzy search (raw SQL migration)
}

model Game {
  id          String   @id @default(cuid())
  source      String
  sourceId    String
  roundId     String?
  round       Round?   @relation(fields: [roundId], references: [id])
  board       Int?
  whiteId     String
  blackId     String
  white       Player   @relation("white", fields: [whiteId], references: [id])
  black       Player   @relation("black", fields: [blackId], references: [id])
  whiteRating Int?                         // rating at time of game
  blackRating Int?
  initialFen  String?
  currentFen  String
  status      GameStatus @default(SCHEDULED) // SCHEDULED | LIVE | FINISHED
  result      String   @default("*")
  termination String?
  eco         String?
  openingName String?
  timeControl String?
  pgn         String?                      // final PGN when finished
  startedAt   DateTime?
  endedAt     DateTime?
  moves       Move[]
  updatedAt   DateTime @updatedAt
  @@unique([source, sourceId])
  @@index([status])
  @@index([roundId])
  @@index([whiteId]) @@index([blackId])
}

model Move {
  gameId  String
  game    Game    @relation(fields: [gameId], references: [id], onDelete: Cascade)
  ply     Int
  san     String
  uci     String
  fen     String
  clockMs Int?
  evalCp  Int?
  at      DateTime?
  @@id([gameId, ply])
}

model Standing {        // optional; can also be computed from results
  roundId  String
  playerId String
  points   Float
  played   Int
  rank     Int?
  @@id([roundId, playerId])
}
```

Notes:
- **Move corrections** (`reset`): delete moves `ply >= firstChangedPly` for the game, insert new ones, in one transaction.
- Search: enable `pg_trgm` extension, GIN index on `Player.name` and `Event.name` → `ILIKE` / similarity search is enough for v1 (no Elasticsearch needed).
- Times stored as UTC `timestamptz`.

## Redis keys

| Key | Type | TTL | Content |
|-----|------|-----|---------|
| `game:{id}:state` | String (JSON) | 24 h after finish | Full `GameState` |
| `round:{id}` | String (JSON `RoundInfo`) | 24 h after finish | **As built (D-80):** round name, event name, status, source URL, ordered `boards: [{board, gameId}]` (replaces the planned `round:{id}:games` sorted set) |
| `live:games` | Set | – | Ids of all currently live games |
| `featured` | String (JSON) | – | Current featured games list |
| `cache:http:{path}` | String | 5–60 s | Cached REST responses |
| `viewers:game:{id}` | String (counter) | – | Viewer count (or derive from Socket.IO room size) |
| `worker:leader` | String | 15 s (renewed) | Leader lock |
| `rl:{ip}` | Counter | 60 s | Rate limiting |

Pub/sub channels:

| Channel | Publisher | Message |
|---------|-----------|---------|
| `live:game:{id}` | worker | `move` / `reset` / `end` / `meta` |
| `live:round:{id}` | worker | compact board update |
| `live:home` | worker | featured/event status changes |

## Data retention

- Live state in Redis: until 24 h after game end.
- Games and moves in Postgres: keep forever (small: ~80 moves × ~100 bytes per game).
- Logs: 14–30 days.
