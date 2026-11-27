import { z } from 'zod';

/** Treat `FOO=` (empty string in .env) as "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    ROLE: z.enum(['all', 'api', 'worker']).default('all'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    WEB_ORIGIN: z
      .string()
      .default('http://localhost:5173')
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url()).min(1)),
    REDIS_URL: optional(
      z.url({
        protocol: /^rediss?$/,
        error:
          'must look like redis://user:password@host:port (or rediss:// for TLS); the value itself is not shown',
      }),
    ),
    /** Optional key/channel prefix, e.g. `liveboard:`, when sharing a Redis with other apps. */
    REDIS_PREFIX: z
      .string()
      .max(64)
      .regex(/^[A-Za-z0-9:_-]*$/)
      .default(''),
    LICHESS_TOKEN: optional(z.string()),
    /** Admin area (D-87): one shared password; both must be set to enable it. */
    ADMIN_PASSWORD: optional(z.string().min(12, 'use at least 12 characters')),
    ADMIN_SESSION_SECRET: optional(z.string().min(32, 'use at least 32 random characters')),
    /** Fake-live replay of PGN fixtures. Defaults to on, except in production. */
    REPLAY_ENABLED: optional(
      z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1'),
    ),
    LICHESS_TV_ENABLED: optional(
      z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1'),
    ),
    LICHESS_TV_CHANNELS: z
      .string()
      .default('best,blitz,rapid,classical')
      .transform((s) =>
        s
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
      ),
    LICHESS_BROADCAST_ENABLED: optional(
      z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1'),
    ),
    /** Lichess broadcast tier filter: 3 = all official, 4 = high, 5 = best only. */
    LICHESS_BROADCAST_MIN_TIER: z.coerce.number().int().min(0).max(5).default(4),
    /** Rounds streamed at once (one HTTP stream each). */
    LICHESS_BROADCAST_MAX_ROUNDS: z.coerce.number().int().min(1).max(20).default(2),
    LICHESS_BASE_URL: z.url().default('https://lichess.org'),
    /** Contact URL or address included in the User-Agent Lichess sees (recommended by Lichess). */
    LICHESS_CONTACT: optional(z.string().max(200)),
    REPLAY_INTERVAL_MS: z.coerce.number().int().min(100).max(600_000).default(3000),
  })
  .superRefine((env, ctx) => {
    if (!env.ADMIN_PASSWORD !== !env.ADMIN_SESSION_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_SESSION_SECRET'],
        message: 'set both ADMIN_PASSWORD and ADMIN_SESSION_SECRET, or neither (admin disabled)',
      });
    }
    if (!env.REDIS_URL && env.ROLE !== 'all') {
      ctx.addIssue({
        code: 'custom',
        path: ['ROLE'],
        message: 'must be "all" when REDIS_URL is empty (the in-memory store is single-process)',
      });
    }
  })
  .transform((env) => ({
    ...env,
    REPLAY_ENABLED: env.REPLAY_ENABLED ?? env.NODE_ENV !== 'production',
    LICHESS_TV_ENABLED: env.LICHESS_TV_ENABLED ?? env.NODE_ENV !== 'test',
    LICHESS_BROADCAST_ENABLED: env.LICHESS_BROADCAST_ENABLED ?? env.NODE_ENV !== 'test',
  }));

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
