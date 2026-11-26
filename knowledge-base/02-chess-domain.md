# 02 — Chess Domain Basics

Everything the code needs to know about chess data. You don't need to be a strong player to build this, but you must understand these formats.

## Board & position

- **Squares:** files `a`–`h` (left→right from White), ranks `1`–`8`. `e4` = file e, rank 4.
- **Pieces:** K king, Q queen, R rook, B bishop, N knight, P pawn (pawns usually have no letter in notation). Uppercase = White, lowercase = Black in FEN.
- **Ply** = one half-move (one player's move). **Move number** counts White+Black pairs. Ply 1 = 1.e4, ply 2 = 1...e5. Our URLs and indices use **ply**.

## FEN (Forsyth–Edwards Notation) — a snapshot of one position

```
rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1
```

| Field | Example | Meaning |
|-------|---------|---------|
| Piece placement | `rnbqkbnr/.../RNBQKBNR` | Rank 8 → rank 1, digits = empty squares |
| Side to move | `b` | `w` or `b` |
| Castling rights | `KQkq` | `-` if none |
| En passant target | `e3` | `-` if none |
| Halfmove clock | `0` | For the 50-move rule |
| Fullmove number | `1` | Increments after Black moves |

**Use:** render a board instantly, store "current position" in Redis, send to new viewers.

## PGN (Portable Game Notation) — a whole game

```
[Event "World Championship 2026"]
[Site "Venue, City"]
[Date "2026.11.09"]
[Round "5"]
[White "Player A"]
[Black "Player B"]
[Result "*"]
[WhiteElo "2830"]
[BlackElo "2790"]
[TimeControl "7200+30"]
[ECO "C65"]

1. e4 { [%clk 1:59:58] } e5 { [%clk 1:59:51] } 2. Nf3 Nc6 3. Bb5 Nf6 *
```

- **Tag pairs** hold metadata. `Result`: `1-0`, `0-1`, `1/2-1/2`, or `*` (ongoing).
- **Move text** in SAN, optionally with comments `{ }`.
- **`[%clk h:mm:ss]`** comments carry each player's remaining time after the move — this is how broadcasts send clocks.
- **`[%eval 0.35]`** may carry an engine evaluation.
- Tournament broadcasts deliver **multi-game PGN** (one PGN per board, concatenated).

## Move notation

| Format | Example | Where used |
|--------|---------|-----------|
| **SAN** (Standard Algebraic) | `Nf3`, `exd5`, `O-O`, `e8=Q+`, `Qxf7#` | Human display, PGN |
| **UCI / LAN** | `g1f3`, `e7e8q` | Engines, APIs (Lichess TV `lm` field), highlighting from/to squares |

Symbols: `x` capture, `+` check, `#` checkmate, `O-O` / `O-O-O` castling, `=Q` promotion. Annotation glyphs `!`, `?`, `!!`, `??`, `!?`, `?!` may appear.

Convert between them with **chess.js** — never hand-parse.

## Clocks & time controls

- `TimeControl "5400+30"` → 90 min base + 30 s increment per move. Classical events often have multi-stage controls (e.g. `40/5400:1800+30`).
- Display: the side to move's clock **counts down locally** in the browser; the server sends authoritative remaining times on each move plus the timestamp of the move, and the client computes `remaining - (now - moveTimestamp)`.
- Broadcast clocks are often only as accurate as the DGT board feed — treat them as approximate.

## Results & game end

| Result | Reasons |
|--------|---------|
| `1-0` / `0-1` | Checkmate, resignation, timeout, forfeit |
| `1/2-1/2` | Agreement, stalemate, threefold repetition, 50-move rule, insufficient material |
| `*` | Ongoing or unknown |

## Ratings & titles

- Ratings: FIDE (classical/rapid/blitz), or site ratings on Lichess. Always label which one.
- Titles: GM, IM, FM, CM, WGM, WIM, WFM, WCM, plus online ones (LM, BOT on Lichess). Show as a small badge before the name.

## Openings

- **ECO codes** A00–E99 group openings (e.g. C65 = Ruy Lopez, Berlin Defence).
- Opening name can be derived from moves using an open dataset (e.g. the `lichess-org/chess-openings` TSV files, CC0) — match the longest known move sequence.

## Engine evaluation

- Measured in **centipawns** (cp, 100 = one pawn advantage for White) or **mate in N**.
- Positive = White better. Display as an eval bar clamped to about ±10 pawns and convert to a % via a sigmoid, e.g. `winPct = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)` (the formula Lichess uses).
- Stockfish runs in the browser as WebAssembly inside a Web Worker; speak to it via the **UCI protocol** (`position fen ...`, `go depth 18`, read `info ... score cp ... pv ...`).

## Edge cases to handle

- Games starting from a non-standard position (`[SetUp "1"] [FEN "..."]`) — Chess960, puzzles, odds.
- Board feed errors in broadcasts: moves occasionally get **corrected/retracted** — the PGN for a game can shrink. The client must handle "replace the whole move list", not only "append a move".
- Games with zero moves yet (pairing published, not started).
- Forfeits/byes (no moves, result set).
- Player name spelling variations across sources — normalize with FIDE ID when available.
