import type {
  AdminMatchesResponse,
  MatchSettings,
  MatchSettingsPatch,
  RoundResponse,
} from '@chess/shared';
import { ApiRequestError, getJson } from '../../lib/api.ts';
import { API_URL } from '../../lib/config.ts';

/** Admin calls (KB 07 "Revamp endpoints"); the session is an httpOnly cookie (D-87). */
async function send<T>(method: 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiRequestError(
      res.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `Request failed (${res.status})`,
    );
  }
  return data as T;
}

export const adminApi = {
  login: (password: string) => send<{ ok: true }>('POST', '/api/admin/login', { password }),
  logout: () => send<{ ok: true }>('POST', '/api/admin/logout'),
  session: (signal?: AbortSignal) => getJson<{ ok: true }>('/api/admin/session', signal),
  matches: (signal?: AbortSignal) => getJson<AdminMatchesResponse>('/api/admin/matches', signal),
  round: (roundId: string, signal?: AbortSignal) =>
    getJson<RoundResponse>(`/api/admin/rounds/${encodeURIComponent(roundId)}`, signal),
  patch: (matchId: string, patch: MatchSettingsPatch) =>
    send<{ settings: MatchSettings }>(
      'PATCH',
      `/api/admin/matches/${encodeURIComponent(matchId)}`,
      patch,
    ),
};

export const isUnauthorized = (e: unknown) => e instanceof ApiRequestError && e.status === 401;
