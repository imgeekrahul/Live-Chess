import { z } from 'zod';
import type { ApiError, GameState, LiveResponse, RoundInfo, RoundResponse } from '@chess/shared';
import { DOCS, type MatchSettings } from '@chess/shared';
import { toSummary } from '../../domain/gameState.ts';
import { visibleBoards } from './matchView.ts';
import type { FastifyInstance } from 'fastify';
import type { Store } from '../../store/index.ts';

export const GameIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

const error = (code: string, message: string): ApiError => ({ error: { code, message } });

/** KB 07 REST endpoints (Phase 1 subset). Cache headers per KB 10 "Caching layers". */
export function registerRoutes(app: FastifyInstance, store: Store): void {
  app.get('/api/live', async (_req, reply): Promise<LiveResponse> => {
    reply.header('cache-control', 'public, max-age=2, stale-while-revalidate=5');
    return { featured: await store.getFeatured() };
  });

  app.get<{ Params: { gameId: string } }>('/api/games/:gameId', async (req, reply) => {
    const id = GameIdSchema.safeParse(req.params.gameId);
    if (!id.success) return reply.status(400).send(error('BAD_GAME_ID', 'Invalid game id'));
    const game: GameState | null = await store.getGame(id.data);
    if (!game) {
      return reply.status(404).send(error('GAME_NOT_FOUND', `Game ${id.data} does not exist`));
    }
    reply.header('cache-control', 'public, max-age=1, stale-while-revalidate=5');
    return game;
  });

  app.get<{ Params: { roundId: string } }>('/api/rounds/:roundId', async (req, reply) => {
    const id = GameIdSchema.safeParse(req.params.roundId);
    if (!id.success) return reply.status(400).send(error('BAD_ROUND_ID', 'Invalid round id'));
    const round = await store.getRound(id.data);
    if (!round) {
      return reply.status(404).send(error('ROUND_NOT_FOUND', `Round ${id.data} does not exist`));
    }
    // Boards the admin hid (D-86) are left out.
    const settings = await store.getDoc<Record<string, MatchSettings>>(DOCS.settings);
    const body = await roundResponse(store, round, visibleBoards(round, settings?.[round.eventId]));
    reply.header('cache-control', 'public, max-age=2, stale-while-revalidate=5');
    return body;
  });
}

/** Round info (without the raw board list) + a summary per board, in board order. */
export async function roundResponse(
  store: Store,
  round: RoundInfo,
  boards: RoundInfo['boards'],
): Promise<RoundResponse> {
  const states = await store.getGames(boards.map((b) => b.gameId));
  const games = boards.flatMap((b, i) => {
    const state = states[i];
    return state ? [toSummary(state, undefined, b.board)] : [];
  });
  const { id, eventId, eventName, name, status, sourceUrl, updatedAt } = round;
  return {
    round: { id, eventId, eventName, name, status, updatedAt, ...(sourceUrl && { sourceUrl }) },
    games,
  };
}
