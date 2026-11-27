import { z } from 'zod';
import {
  ClocksSchema,
  GameStatusSchema,
  PlayerRefSchema,
  ResultSchema,
  UciSchema,
} from './game.ts';

/** REST payloads (KB 07). */

export const ApiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Compact game summary used by mini boards (home grid, later round grids). */
export const GameSummarySchema = z.object({
  gameId: z.string().min(1),
  white: PlayerRefSchema,
  black: PlayerRefSchema,
  fen: z.string().min(1),
  lastMove: UciSchema.optional(),
  clocks: ClocksSchema,
  status: GameStatusSchema,
  result: ResultSchema,
  ply: z.number().int().nonnegative(),
  /** Short context label, e.g. "Lichess TV · Blitz" or "Grand Tour – Round 5". */
  label: z.string().max(200).optional(),
  /** Set for tournament games: links the card to its round page. */
  roundId: z.string().min(1).max(64).optional(),
  /** Board number within the round. */
  board: z.number().int().positive().optional(),
});
export type GameSummary = z.infer<typeof GameSummarySchema>;

/**
 * A tournament round's live roster (hot store, key `round:{id}`). Phase 2 keeps it in
 * Redis/memory only; Postgres persistence comes with the hosting decision.
 */
export const RoundInfoSchema = z.object({
  id: z.string().min(1).max(64),
  eventId: z.string().min(1).max(64),
  eventName: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  status: GameStatusSchema,
  /** Upstream page (e.g. the Lichess broadcast round), for attribution. */
  sourceUrl: z.url().optional(),
  boards: z.array(
    z.object({ board: z.number().int().positive(), gameId: z.string().min(1).max(64) }),
  ),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type RoundInfo = z.infer<typeof RoundInfoSchema>;

/** `GET /api/rounds/:roundId`: round info (without the raw board list) + every board, in order. */
export const RoundResponseSchema = z.object({
  round: RoundInfoSchema.omit({ boards: true }),
  games: z.array(GameSummarySchema),
});
export type RoundResponse = z.infer<typeof RoundResponseSchema>;

/** `GET /api/live`. Phase 1: featured games only; `events`/`upcoming` arrive in Phase 2. */
export const LiveResponseSchema = z.object({
  featured: z.array(GameSummarySchema),
});
export type LiveResponse = z.infer<typeof LiveResponseSchema>;

export const HealthResponseSchema = z.object({ status: z.literal('ok') });
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
