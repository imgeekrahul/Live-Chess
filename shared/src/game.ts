import { z } from 'zod';

/** Domain model shared by backend and frontend (KB 06 "Internal domain model"). */

const IsoDateTime = z.iso.datetime({ offset: true });
const Id = z.string().min(1).max(64);
const NonNegativeMs = z.number().int().nonnegative();

export const ColorSchema = z.enum(['white', 'black']);
export type Color = z.infer<typeof ColorSchema>;

export const ResultSchema = z.enum(['1-0', '0-1', '1/2-1/2', '*']);
export type Result = z.infer<typeof ResultSchema>;

export const GameSourceSchema = z.enum(['lichess-broadcast', 'lichess-tv', 'pgn-poll', 'replay']);
export type GameSource = z.infer<typeof GameSourceSchema>;

export const GameStatusSchema = z.enum(['scheduled', 'live', 'finished']);
export type GameStatus = z.infer<typeof GameStatusSchema>;

export const PlayerRefSchema = z.object({
  id: Id,
  name: z.string().min(1).max(200),
  title: z.string().max(10).optional(),
  rating: z.number().int().nonnegative().optional(),
  fideId: z.number().int().positive().optional(),
  /** ISO 3166 alpha-3 / FIDE federation code, used for the flag. */
  federation: z.string().max(8).optional(),
});
export type PlayerRef = z.infer<typeof PlayerRefSchema>;

/** UCI move, e.g. `e2e4` or `e7e8q`. */
export const UciSchema = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

export const MoveRecordSchema = z.object({
  /** 1-based half-move index. */
  ply: z.number().int().positive(),
  san: z.string().min(1).max(16),
  uci: UciSchema,
  /** Position AFTER the move. */
  fen: z.string().min(1).max(100),
  /** Mover's remaining time after the move. */
  clockMs: NonNegativeMs.optional(),
  /** When we received the move. */
  at: IsoDateTime.optional(),
});
export type MoveRecord = z.infer<typeof MoveRecordSchema>;

export const ClocksSchema = z.object({
  whiteMs: NonNegativeMs.optional(),
  blackMs: NonNegativeMs.optional(),
  /** Moment the clock values were true; the running side counts down from here. */
  updatedAt: IsoDateTime,
});
export type Clocks = z.infer<typeof ClocksSchema>;

export const GameStateSchema = z
  .object({
    id: Id,
    source: GameSourceSchema,
    sourceId: z.string().min(1).max(128),
    eventId: Id.optional(),
    roundId: Id.optional(),
    white: PlayerRefSchema,
    black: PlayerRefSchema,
    initialFen: z.string().min(1).max(100),
    moves: z.array(MoveRecordSchema),
    fen: z.string().min(1).max(100),
    turn: ColorSchema,
    clocks: ClocksSchema,
    status: GameStatusSchema,
    result: ResultSchema,
    termination: z.string().max(64).optional(),
    /** Equals moves.length; acts as the live-update sequence number. */
    ply: z.number().int().nonnegative(),
    updatedAt: IsoDateTime,
  })
  .refine((g) => g.ply === g.moves.length, {
    message: 'ply must equal moves.length',
    path: ['ply'],
  });
export type GameState = z.infer<typeof GameStateSchema>;
