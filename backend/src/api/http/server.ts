import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyBaseLogger, type FastifyError } from 'fastify';
import type { ApiError, HealthResponse } from '@chess/shared';
import type { Env } from '../../config/env.ts';
import type { Logger } from '../../config/logger.ts';
import type { PubSub, Store } from '../../store/index.ts';
import { attachLiveSocket } from '../ws/liveSocket.ts';
import { registerAdminRoutes } from './admin.ts';
import { registerMatchRoutes } from './matches.ts';
import { registerRoutes } from './routes.ts';

export interface ServerDeps {
  env: Pick<Env, 'NODE_ENV' | 'WEB_ORIGIN'> &
    Partial<Pick<Env, 'LICHESS_BROADCAST_MIN_TIER' | 'ADMIN_PASSWORD' | 'ADMIN_SESSION_SECRET'>>;
  logger: Logger;
  store: Store;
  /** When given, the Socket.IO `/live` namespace is attached and bridged to this bus. */
  pubsub?: PubSub;
}

const apiError = (code: string, message: string): ApiError => ({ error: { code, message } });

export async function buildServer({ env, logger, store, pubsub }: ServerDeps) {
  // Typed as Fastify's base logger so the app is a plain FastifyInstance for route modules.
  const app = Fastify({
    loggerInstance: logger as FastifyBaseLogger,
    // Behind Vercel's proxy: req.ip must be the visitor (admin login limiter), not the proxy.
    trustProxy: env.NODE_ENV === 'production',
  });

  // JSON-only API: CSP is the frontend host's job (KB 12); keep the other Helmet headers.
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: env.WEB_ORIGIN, methods: ['GET', 'HEAD'] });

  app.setErrorHandler<FastifyError>((err, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error({ err }, 'request failed');
    const hide = status >= 500 && env.NODE_ENV === 'production';
    return reply
      .status(status)
      .send(
        apiError(
          status >= 500 ? 'INTERNAL' : (err.code ?? 'BAD_REQUEST'),
          hide ? 'Internal server error' : err.message,
        ),
      );
  });

  app.setNotFoundHandler((req, reply) =>
    reply.status(404).send(apiError('NOT_FOUND', `Route ${req.method} ${req.url} not found`)),
  );

  app.get('/health', async (): Promise<HealthResponse> => ({ status: 'ok' }));

  app.get('/ready', async (_req, reply) => {
    const storeOk = await store.ping().catch(() => false);
    return reply
      .status(storeOk ? 200 : 503)
      .send({ status: storeOk ? 'ready' : 'not-ready', checks: { store: storeOk } });
  });

  registerRoutes(app, store);

  const minTier = env.LICHESS_BROADCAST_MIN_TIER ?? 4;

  registerMatchRoutes(app, store, minTier);

  registerAdminRoutes(app, {
    store,

    pubsub,

    password: env.ADMIN_PASSWORD,

    secret: env.ADMIN_SESSION_SECRET,

    minTier,

    secureCookie: env.NODE_ENV === 'production',
  });

  if (pubsub) {
    const live = await attachLiveSocket(app.server, {
      store,
      pubsub,
      logger: logger.child({ mod: 'ws' }),
      origins: env.WEB_ORIGIN,
    });
    // Close websockets before Fastify closes the HTTP server, or close() would wait on them.
    app.addHook('preClose', async () => live.close());
  }

  return app;
}

export type App = Awaited<ReturnType<typeof buildServer>>;
