import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, getJson } from './api.ts';

const respond = (status: number, body: unknown) =>
  vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );

describe('getJson', () => {
  it('returns the parsed body on success', async () => {
    await expect(getJson('/api/live', undefined, respond(200, { featured: [] }))).resolves.toEqual({
      featured: [],
    });
  });

  it('throws the server error envelope', async () => {
    const f = respond(404, { error: { code: 'GAME_NOT_FOUND', message: 'nope' } });
    const err = await getJson('/api/games/x', undefined, f).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 404, code: 'GAME_NOT_FOUND', message: 'nope' });
  });

  it('falls back to a generic error for non-JSON failures', async () => {
    const err = await getJson('/api/live', undefined, respond(502, 'Bad Gateway')).catch(
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });
});
