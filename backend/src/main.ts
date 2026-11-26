import { buildServer, type App } from './api/http/server.ts';
import { loadEnv, type Env } from './config/env.ts';
import { createLogger } from './config/logger.ts';
import { assertStoreReachable, createStoreBundle } from './store/index.ts';
import { startWorker, type Worker } from './worker/index.ts';

let env: Env;
try {
  env = loadEnv();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const logger = createLogger(env);
const bundle = createStoreBundle(env, logger);
logger.info({ role: env.ROLE, store: bundle.kind }, 'booting');
try {
  await assertStoreReachable(bundle.store);
} catch (err) {
  logger.fatal({ err }, 'cannot reach the store (check REDIS_URL)');
  process.exit(1);
}

let app: App | undefined;
let worker: Worker | undefined;

if (env.ROLE !== 'api') worker = await startWorker(bundle, env, logger);
if (env.ROLE !== 'worker') {
  app = await buildServer({ env, logger, store: bundle.store, pubsub: bundle.pubsub });
  await app.listen({ host: env.HOST, port: env.PORT });
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => {
    logger.error('shutdown timed out, forcing exit');
    process.exit(1);
  }, 10_000);
  force.unref();
  try {
    await app?.close(); // stop accepting connections first
    await worker?.stop(); // then close upstream streams
    await bundle.pubsub.close();
    await bundle.store.close();
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (err) => {
  logger.fatal({ err }, 'unhandled rejection');
  process.exit(1);
});
