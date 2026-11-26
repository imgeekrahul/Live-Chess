import { z } from 'zod';
import type { ApiError, GameState, LiveResponse } from '@chess/shared';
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
}
