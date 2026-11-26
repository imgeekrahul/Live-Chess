import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyError } from 'fastify';
import type { ApiError, HealthResponse } from '@chess/shared';
import type { Env } from '../../config/env.ts';
import type { Logger } from '../../config/logger.ts';
import type { Store } from '../../store/index.ts';

export interface ServerDeps {
  env: Pick<Env, 'NODE_ENV' | 'WEB_ORIGIN'>;
  logger: Logger;
  store: Store;
}

const apiError = (code: string, message: string): ApiError => ({ error: { code, message } });

export async function buildServer({ env, logger, store }: ServerDeps) {
  const app = Fastify({ loggerInstance: logger });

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

  return app;
}

export type App = Awaited<ReturnType<typeof buildServer>>;
