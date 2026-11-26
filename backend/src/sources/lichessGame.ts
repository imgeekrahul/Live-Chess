import { Chess } from 'chess.js';
import { z } from 'zod';
import { START_FEN, type MoveRecord, type PlayerRef, type Result } from '@chess/shared';
import type { GameSnapshot } from '../domain/gameState.ts';

/** Line shapes of `GET /api/stream/game/{id}` (verified against live API 2026-11-26). */

const LichessPlayerSchema = z.looseObject({
  user: z
    .looseObject({ id: z.string(), name: z.string(), title: z.string().optional() })
    .optional(),
  rating: z.number().optional(),
  aiLevel: z.number().optional(),
});
type LichessPlayer = z.infer<typeof LichessPlayerSchema>;

const InfoLineSchema = z.looseObject({
  id: z.string(),
  variant: z.looseObject({ key: z.string() }).optional(),
  initialFen: z.string().optional(),
  players: z.object({ white: LichessPlayerSchema, black: LichessPlayerSchema }),
  status: z.looseObject({ name: z.string() }).optional(),
  winner: z.enum(['white', 'black']).optional(),
});
type InfoLine = z.infer<typeof InfoLineSchema>;

const PositionLineSchema = z.looseObject({
  fen: z.string().min(1).max(100),
  lm: z
    .string()
    .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
    .optional(),
  wc: z.number().nonnegative().optional(),
  bc: z.number().nonnegative().optional(),
});

export class LichessStreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LichessStreamError';
  }
}

/** Lichess status → our termination label. */
const TERMINATION: Record<string, string> = {
  mate: 'checkmate',
  resign: 'resignation',
  stalemate: 'stalemate',
  timeout: 'abandoned',
  draw: 'agreement',
  outoftime: 'timeout',
  cheat: 'forfeit',
  noStart: 'aborted',
  aborted: 'aborted',
  variantEnd: 'variant end',
};
const ONGOING = new Set(['created', 'started']);

export const lichessGameId = (lichessId: string) => `lichess-${lichessId}`;

function toPlayer(p: LichessPlayer, color: 'white' | 'black', gameId: string): PlayerRef {
  const rating = p.rating !== undefined && Number.isInteger(p.rating) ? p.rating : undefined;
  if (p.user) {
    return {
      id: `lichess-${p.user.id}`,
      name: p.user.name,
      ...(p.user.title && { title: p.user.title }),
      ...(rating !== undefined && { rating }),
    };
  }
  const name = p.aiLevel !== undefined ? `Stockfish level ${p.aiLevel}` : 'Anonymous';
  return { id: `lichess-anon-${gameId}-${color}`, name, ...(rating !== undefined && { rating }) };
}

const board = (fen: string) => fen.split(' ')[0];

/** Piece letter (`Q`, `n`, …) on `square` in a FEN, or undefined if empty. */
export function pieceInFen(fen: string, square: string): string | undefined {
  const rank = 8 - Number(square[1]);
  const file = square.charCodeAt(0) - 97;
  const row = board(fen)?.split('/')[rank];
  if (!row) return undefined;
  let col = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) col += Number(ch);
    else if (col++ === file) return ch;
    if (col > file) return undefined;
  }
  return undefined;
}
const secondsToMs = (s: number | undefined) => (s === undefined ? undefined : Math.round(s * 1000));

/**
 * Rebuilds a full game from one connection of the Lichess game stream. Each position line
 * carries the last move as UCI; we replay it with chess.js to get SAN and verify the
 * resulting board matches Lichess's FEN. A new connection replays from move 1, so use a
 * fresh parser per connection.
 */
export class LichessGameParser {
  readonly lichessId: string;
  #info: InfoLine | undefined;
  #chess: Chess | undefined;
  #initialFen = START_FEN;
  #moves: MoveRecord[] = [];
  #clocks: { whiteMs?: number; blackMs?: number } = {};

  constructor(lichessId: string) {
    this.lichessId = lichessId;
  }

  get hasInfo(): boolean {
    return this.#info !== undefined;
  }

  /** Only standard chess is supported (chess.js has no Chess960/variants). */
  get unsupported(): boolean {
    const key = this.#info?.variant?.key;
    return key !== undefined && key !== 'standard' && key !== 'fromPosition';
  }

  get finished(): boolean {
    const status = this.#info?.status?.name;
    return status !== undefined && !ONGOING.has(status);
  }

  get ply(): number {
    return this.#moves.length;
  }

  /** Feed one parsed NDJSON line. Throws LichessStreamError on data we cannot reconcile. */
  push(line: unknown): void {
    const info = InfoLineSchema.safeParse(line);
    if (info.success) {
      this.#info = info.data;
      if (!this.#chess && info.data.initialFen && info.data.initialFen !== 'startpos') {
        this.#initialFen = info.data.initialFen;
      }
      return;
    }
    const pos = PositionLineSchema.safeParse(line);
    if (!pos.success) return; // unknown line type: ignore (forward compatible)
    const { fen, lm, wc, bc } = pos.data;

    if (!this.#chess) {
      // First position of this connection. Normally the initial position (no lm).
      if (lm) throw new LichessStreamError('first position line already has a move');
      try {
        this.#chess = new Chess(fen);
      } catch {
        throw new LichessStreamError(`invalid FEN from Lichess: ${fen}`);
      }
      this.#initialFen = fen;
    } else if (!lm) {
      if (board(fen) !== board(this.#chess.fen())) {
        throw new LichessStreamError('position changed without a move');
      }
    } else {
      this.#apply(lm, fen);
    }

    const whiteMs = secondsToMs(wc);
    const blackMs = secondsToMs(bc);
    this.#clocks = {
      ...(whiteMs !== undefined && { whiteMs }),
      ...(blackMs !== undefined && { blackMs }),
    };
    const last = this.#moves.at(-1);
    if (last && lm) {
      const moverMs = this.#chess.turn() === 'b' ? whiteMs : blackMs;
      if (moverMs !== undefined) last.clockMs = moverMs;
    }
  }

  #apply(uci: string, fen: string): void {
    const chess = this.#chess!;
    const from = uci.slice(0, 2);
    let to = uci.slice(2, 4);
    let promotion = uci[4];
    // Defensive: some Lichess APIs encode castling as king-takes-rook (e1h1).
    const piece = chess.get(from as Parameters<Chess['get']>[0]);
    const target = chess.get(to as Parameters<Chess['get']>[0]);
    if (piece?.type === 'k' && target?.type === 'r' && target.color === piece.color) {
      to = `${to[0]! > from[0]! ? 'g' : 'c'}${from[1]}`;
    }
    // Game-stream `lm` omits the promotion piece (`a7a8`); read it from Lichess's FEN instead.
    if (!promotion && piece?.type === 'p' && (to[1] === '8' || to[1] === '1')) {
      promotion = pieceInFen(fen, to)?.toLowerCase();
    }
    let san: string;
    try {
      san = chess.move({ from, to, ...(promotion && { promotion }) }).san;
    } catch {
      throw new LichessStreamError(`illegal move ${uci} at ply ${this.#moves.length + 1}`);
    }
    if (board(chess.fen()) !== board(fen)) {
      throw new LichessStreamError(`board mismatch after ${uci} at ply ${this.#moves.length + 1}`);
    }
    this.#moves.push({
      ply: this.#moves.length + 1,
      san,
      uci: `${from}${to}${promotion ?? ''}`,
      fen: chess.fen(),
    });
  }

  #result(): Result {
    if (!this.finished) return '*';
    const winner = this.#info?.winner;
    if (winner === 'white') return '1-0';
    if (winner === 'black') return '0-1';
    const status = this.#info?.status?.name;
    return status === 'aborted' || status === 'noStart' ? '*' : '1/2-1/2';
  }

  /** Full snapshot for the Ingestor; null until the info line has arrived. */
  snapshot(): GameSnapshot | null {
    const info = this.#info;
    if (!info) return null;
    const id = lichessGameId(this.lichessId);
    const status = info.status?.name;
    const termination = this.finished && status ? (TERMINATION[status] ?? status) : undefined;
    return {
      id,
      source: 'lichess-tv',
      sourceId: this.lichessId,
      white: toPlayer(info.players.white, 'white', this.lichessId),
      black: toPlayer(info.players.black, 'black', this.lichessId),
      initialFen: this.#initialFen,
      moves: this.#moves.map((m) => ({ ...m })),
      result: this.#result(),
      ...(termination !== undefined && { termination }),
      ...(this.finished && { status: 'finished' as const }),
      clocks: { ...this.#clocks },
    };
  }
}
