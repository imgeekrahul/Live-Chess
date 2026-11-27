import { buildServer } from './api/http/server.ts';
import { loadEnv } from './config/env.ts';
import { createLogger } from './config/logger.ts';
import { createStoreBundle } from './store/index.ts';

/**
 * Vercel Function entry for the API (KB 11 "Deployment", D-99): Fastify + Socket.IO on one
 * Node http.Server, exported un-started; Vercel feeds it requests and WebSocket upgrades.
 * Runs as ROLE=api against Redis; the worker is a separate Vercel Daemon (ROLE=worker).
 */
// Forced: the Daemon shares the project's env vars, so ROLE can't be set project-wide.
const env = loadEnv({ ...process.env, ROLE: 'api' });
const logger = createLogger(env);
const bundle = createStoreBundle(env, logger);
const app = await buildServer({ env, logger, store: bundle.store, pubsub: bundle.pubsub });
await app.ready();

export default app.server;
