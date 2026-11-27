import type {
  ApiError,
  GameState,
  LiveResponse,
  MatchDetailResponse,
  MatchesResponse,
  RoundResponse,
  StandingsResponse,
} from '@chess/shared';
import { API_URL } from './config.ts';

/** A non-2xx REST response, carrying the server's error envelope when there is one (KB 07). */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

function isApiError(body: unknown): body is ApiError {
  const err = (body as { error?: unknown } | null)?.error as Record<string, unknown> | undefined;
  return typeof err?.code === 'string' && typeof err.message === 'string';
}

/**
 * GET a JSON endpoint. Responses are typed, not validated: the backend validates what it
 * stores, and Zod on the client would cost ~25 KB gzip (D-44).
 */
export async function getJson<T>(
  path: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  cache?: RequestCache,
): Promise<T> {
  const res = await fetchImpl(`${API_URL}${path}`, {
    headers: { accept: 'application/json' },
    signal,
    ...(cache && { cache }),
  });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    if (isApiError(body))
      throw new ApiRequestError(res.status, body.error.code, body.error.message);
    throw new ApiRequestError(res.status, 'HTTP_ERROR', `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const api = {
  getLive: (signal?: AbortSignal) => getJson<LiveResponse>('/api/live', signal),
  getMatches: (signal?: AbortSignal) => getJson<MatchesResponse>('/api/matches', signal),
  getMatch: (matchId: string, signal?: AbortSignal) =>
    getJson<MatchDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}`, signal),
  getStandings: (matchId: string, signal?: AbortSignal) =>
    getJson<StandingsResponse>(`/api/matches/${encodeURIComponent(matchId)}/standings`, signal),
  // `no-cache`: a game is refetched to fill a gap in live moves, so a cached copy is useless.
  getRound: (roundId: string, signal?: AbortSignal) =>
    getJson<RoundResponse>(`/api/rounds/${encodeURIComponent(roundId)}`, signal),
  getGame: (gameId: string, signal?: AbortSignal) =>
    getJson<GameState>(`/api/games/${encodeURIComponent(gameId)}`, signal, fetch, 'no-cache'),
};
