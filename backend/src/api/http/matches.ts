import {
  DOCS,
  type ApiError,
  type EventRound,
  type MatchDetailResponse,
  type MatchesResponse,
  type StandingsResponse,
} from '@chess/shared';
import type { FastifyInstance } from 'fastify';
import type { Store } from '../../store/index.ts';
import { loadMatchData, loadSummary, visibleEntries } from './matchView.ts';
import { GameIdSchema } from './routes.ts';

const error = (code: string, message: string): ApiError => ({ error: { code, message } });

/** Viewer endpoints for the match flow (KB 16 screens 1–3, KB 07 "Revamp endpoints"). */
export function registerMatchRoutes(app: FastifyInstance, store: Store, minTier: number): void {
  app.get('/api/matches', async (_req, reply): Promise<MatchesResponse> => {
    const rows = visibleEntries(await loadMatchData(store), minTier);
    const matches = await Promise.all(rows.map((r) => loadSummary(store, r.entry, r.settings)));
    reply.header('cache-control', 'public, max-age=5, stale-while-revalidate=10');
    return { matches };
  });

  app.get<{ Params: { matchId: string } }>('/api/matches/:matchId', async (req, reply) => {
    const id = GameIdSchema.safeParse(req.params.matchId);
    if (!id.success) return reply.status(400).send(error('BAD_MATCH_ID', 'Invalid match id'));
    const row = visibleEntries(await loadMatchData(store), minTier).find(
      (r) => r.entry.id === id.data,
    );
    if (!row)
      return reply
        .status(404)
        .send(error('MATCH_NOT_FOUND', `Match ${id.data} is not on the site`));
    const [match, event] = await Promise.all([
      loadSummary(store, row.entry, row.settings),
      store.getDoc<{ rounds: EventRound[] }>(DOCS.event(row.entry.id)),
    ]);
    const rounds = event?.rounds ?? [
      {
        id: row.entry.round.id,
        name: row.entry.round.name,
        status: row.entry.round.ongoing ? 'live' : 'upcoming',
      },
    ];
    reply.header('cache-control', 'public, max-age=5, stale-while-revalidate=10');
    const body: MatchDetailResponse = { match, rounds, currentRoundId: row.entry.round.id };
    return body;
  });

  app.get<{ Params: { matchId: string } }>(
    '/api/matches/:matchId/standings',
    async (req, reply) => {
      const id = GameIdSchema.safeParse(req.params.matchId);
      if (!id.success) return reply.status(400).send(error('BAD_MATCH_ID', 'Invalid match id'));
      const standings = await store.getDoc<StandingsResponse>(DOCS.standings(id.data));
      if (!standings) {
        return reply
          .status(404)
          .send(error('STANDINGS_NOT_AVAILABLE', 'No standings for this match yet'));
      }
      reply.header('cache-control', 'public, max-age=30, stale-while-revalidate=60');
      return standings;
    },
  );
}
