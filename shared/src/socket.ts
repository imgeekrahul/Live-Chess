import { z } from 'zod';
import {
  ClocksSchema,
  GameStateSchema,
  GameStatusSchema,
  PlayerRefSchema,
  ResultSchema,
  UciSchema,
} from './game.ts';
import { GameSummarySchema } from './api.ts';

/** Socket.IO payloads (KB 07, namespace `/live`). */

const GameId = z.string().min(1).max(64);

// ---- client → server ----
export const GameSubscribeSchema = z.object({ gameId: GameId });
export type GameSubscribe = z.infer<typeof GameSubscribeSchema>;

export const RoundSubscribeSchema = z.object({ roundId: GameId });
export type RoundSubscribe = z.infer<typeof RoundSubscribeSchema>;

export type SubscribeAck = { ok: true; ply: number } | { ok: false; error: string };
export type SimpleAck = { ok: true } | { ok: false; error: string };

// ---- server → client ----
export const GameMoveEventSchema = z.object({
  gameId: GameId,
  ply: z.number().int().positive(),
  san: z.string().min(1),
  uci: UciSchema,
  fen: z.string().min(1),
  clocks: ClocksSchema,
  at: z.iso.datetime({ offset: true }),
});
export type GameMoveEvent = z.infer<typeof GameMoveEventSchema>;

export const GameResetEventSchema = z.object({ gameId: GameId, state: GameStateSchema });
export type GameResetEvent = z.infer<typeof GameResetEventSchema>;

export const GameEndEventSchema = z.object({
  gameId: GameId,
  result: ResultSchema,
  termination: z.string().optional(),
});
export type GameEndEvent = z.infer<typeof GameEndEventSchema>;

export const GameMetaEventSchema = z.object({
  gameId: GameId,
  white: PlayerRefSchema.optional(),
  black: PlayerRefSchema.optional(),
  status: GameStatusSchema.optional(),
});
export type GameMetaEvent = z.infer<typeof GameMetaEventSchema>;

export const HomeUpdateEventSchema = z.object({ featured: z.array(GameSummarySchema) });
export type HomeUpdateEvent = z.infer<typeof HomeUpdateEventSchema>;

/**
 * Batched board changes for one round (KB 07 `round:board`): at most one message per round
 * every ~500 ms, carrying the latest summary of each board that changed.
 */
export const RoundBoardEventSchema = z.object({
  roundId: GameId,
  boards: z.array(GameSummarySchema),
});
export type RoundBoardEvent = z.infer<typeof RoundBoardEventSchema>;

export const ViewersEventSchema = z.object({
  gameId: GameId,
  count: z.number().int().nonnegative(),
});
export type ViewersEvent = z.infer<typeof ViewersEventSchema>;

/** Typed event maps for `socket.io` / `socket.io-client` generics. */
export interface ServerToClientEvents {
  'game:move': (e: GameMoveEvent) => void;
  'game:reset': (e: GameResetEvent) => void;
  'game:end': (e: GameEndEvent) => void;
  'game:meta': (e: GameMetaEvent) => void;
  'home:update': (e: HomeUpdateEvent) => void;
  'round:board': (e: RoundBoardEvent) => void;
  viewers: (e: ViewersEvent) => void;
}

export interface ClientToServerEvents {
  'game:subscribe': (p: GameSubscribe, ack: (a: SubscribeAck) => void) => void;
  'game:unsubscribe': (p: GameSubscribe) => void;
  'home:subscribe': (p: Record<string, never>, ack: (a: SimpleAck) => void) => void;
  'home:unsubscribe': (p: Record<string, never>) => void;
  'round:subscribe': (p: RoundSubscribe, ack: (a: SimpleAck) => void) => void;
  'round:unsubscribe': (p: RoundSubscribe) => void;
}
