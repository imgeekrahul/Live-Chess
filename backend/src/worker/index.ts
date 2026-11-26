import type { Env } from '../config/env.ts';
import type { Logger } from '../config/logger.ts';
import { DEFAULT_FIXTURES, ReplaySource } from '../sources/replay.ts';
import type { Source } from '../sources/types.ts';
import type { StoreBundle } from '../store/index.ts';
import { Ingestor } from './ingestor.ts';

export interface Worker {
  stop(): Promise<void>;
}

export async function startWorker(
  { store, pubsub }: StoreBundle,
  env: Pick<Env, 'REPLAY_ENABLED' | 'REPLAY_INTERVAL_MS'>,
  logger: Logger,
): Promise<Worker> {
  const ingestor = new Ingestor({ store, pubsub, logger: logger.child({ mod: 'ingestor' }) });
  const sources: Source[] = [];

  if (env.REPLAY_ENABLED) {
    sources.push(
      new ReplaySource({
        files: DEFAULT_FIXTURES,
        intervalMs: env.REPLAY_INTERVAL_MS,
        logger: logger.child({ mod: 'replay' }),
      }),
    );
  }

  for (const s of sources) await s.start(ingestor);
  logger.info({ sources: sources.map((s) => s.name) }, 'worker started');

  return {
    async stop() {
      await Promise.all(sources.map((s) => s.stop()));
      await ingestor.stop();
      logger.info('worker stopped');
    },
  };
}
