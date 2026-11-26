# 14 — Glossary

## Chess terms

| Term | Meaning |
|------|---------|
| **Ply** | One half-move (a single player's move). Our sequence number for live updates. |
| **FEN** | One-line text description of a single position. See [02](02-chess-domain.md). |
| **PGN** | Text format for a whole game: metadata tags + moves. |
| **SAN** | Standard Algebraic Notation, e.g. `Nf3`, `exd5`, `O-O`. |
| **UCI (move)** | From-to square notation, e.g. `g1f3`. Also the name of the engine protocol. |
| **ECO** | Encyclopaedia of Chess Openings code (A00–E99). |
| **Time control** | Base time + increment, e.g. 90 min + 30 s. Classical / Rapid / Blitz / Bullet. |
| **Increment** | Seconds added to a player's clock after each move. |
| **OTB** | Over-the-board — physical tournament, as opposed to online. |
| **Broadcast / relay** | Live transmission of an OTB event's moves, usually from electronic boards. |
| **DGT board** | Electronic chessboard that detects piece moves and sends them to software. |
| **Round** | A set of games played at the same time in a tournament. |
| **Board (number)** | Position of a game in a round (Board 1 = top pairing). |
| **Pairing** | Which players face each other in a round. |
| **Swiss / Round-robin** | Tournament formats: Swiss pairs by score; round-robin = everyone plays everyone. |
| **Standings** | Tournament table: points, games played, tiebreaks. |
| **Elo / rating** | Number estimating playing strength (FIDE or site rating). |
| **Title** | GM, IM, FM, CM, WGM, WIM, WFM, WCM (FIDE); LM, BOT (Lichess). |
| **Federation** | Player's national chess federation (shown as flag). |
| **Centipawn (cp)** | 1/100 of a pawn — engine evaluation unit. |
| **Eval bar** | Visual bar showing which side the engine thinks is better. |
| **PV** | Principal variation — engine's best line. |
| **Chess960** | Variant with shuffled back-rank start position (needs custom FEN). |
| **Broadcast delay** | Intentional delay (e.g. 15 min) on move transmission for anti-cheating. |

## Technical terms

| Term | Meaning |
|------|---------|
| **WebSocket** | Persistent two-way connection between browser and server for real-time push. |
| **Socket.IO** | Library on top of WebSocket adding rooms, reconnects, acknowledgements, fallbacks. |
| **Room** | A Socket.IO group of sockets; emitting to a room reaches everyone watching that game. |
| **Fan-out** | Sending one message to many recipients. |
| **Pub/Sub** | Publish/subscribe messaging (Redis) connecting workers and API servers. |
| **NDJSON** | Newline-delimited JSON: one JSON object per line, used by Lichess streams. |
| **Adapter (source)** | Our module that converts one external feed into internal events. |
| **Worker** | Background process that ingests external feeds. |
| **Leader lock** | Redis key ensuring only one worker connects upstream at a time. |
| **Delta vs snapshot** | Delta = only the change (one move); snapshot = full state. |
| **Thundering herd** | Many clients reconnecting/refetching at the same moment. |
| **Sticky session** | Load balancer always routes a client to the same server instance. |
| **CDN** | Content Delivery Network — caches files/responses near users. |
| **WASM** | WebAssembly — lets Stockfish (C++) run fast inside the browser. |
| **Web Worker** | Background browser thread; keeps the engine from freezing the UI. |
| **LCP / CLS** | Core Web Vitals: Largest Contentful Paint, Cumulative Layout Shift. |
| **Zod** | TypeScript schema validation library. |
| **ORM (Prisma)** | Typed database access layer and migration tool. |
