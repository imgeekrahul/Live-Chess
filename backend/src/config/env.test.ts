import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.ts';

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv({});
    expect(env).toMatchObject({ ROLE: 'all', PORT: 4000, WEB_ORIGIN: ['http://localhost:5173'] });
    expect(env.REDIS_URL).toBeUndefined();
  });

  it('treats empty strings as unset', () => {
    const env = loadEnv({ REDIS_URL: '', LICHESS_TOKEN: '' });
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.LICHESS_TOKEN).toBeUndefined();
  });

  it('splits comma-separated origins', () => {
    expect(loadEnv({ WEB_ORIGIN: 'https://a.example, https://b.example' }).WEB_ORIGIN).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it('requires ROLE=all without Redis', () => {
    expect(() => loadEnv({ ROLE: 'api' })).toThrow(/ROLE/);
    expect(loadEnv({ ROLE: 'api', REDIS_URL: 'redis://localhost:6379' }).ROLE).toBe('api');
  });

  it('rejects invalid values', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadEnv({ REDIS_URL: 'http://nope' })).toThrow(/REDIS_URL/);
  });
});
