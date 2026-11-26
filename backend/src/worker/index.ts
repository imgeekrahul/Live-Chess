import { APP_NAME } from '@chess/shared';
import type { Env } from '../config/env.ts';
import type { Logger } from '../config/logger.ts';
import { LichessClient } from '../sources/lichessClient.ts';
import { LichessTvSource } from '../sources/lichessTv.ts';
import { DEFAULT_FIXTURES, ReplaySource } from '../sources/replay.ts';
import type { Source } from '../sources/types.ts';
import type { StoreBundle } from '../store/index.ts';
import { Ingestor } from './ingestor.ts';

export interface Worker {
  stop(): Promise<void>;
}

type WorkerEnv = Pick<
  Env,
  | 'REPLAY_ENABLED'
  | 'REPLAY_INTERVAL_MS'
  | 'LICHESS_TV_ENABLED'
  | 'LICHESS_TV_CHANNELS'
  | 'LICHESS_BASE_URL'
  | 'LICHESS_TOKEN'
  | 'LICHESS_CONTACT'
>;

export const userAgent = (contact?: string) => `${APP_NAME}/0.1${contact ? ` (+${contact})` : ''}`;

export async function startWorker(
  { store, pubsub }: StoreBundle,
  env: WorkerEnv,
  logger: Logger,
): Promise<Worker> {
  const ingestor = new Ingestor({ store, pubsub, logger: logger.child({ mod: 'ingestor' }) });
  const sources: Source[] = [];

  if (env.LICHESS_TV_ENABLED) {
    const client = new LichessClient({
      baseUrl: env.LICHESS_BASE_URL,
      userAgent: userAgent(env.LICHESS_CONTACT),
      token: env.LICHESS_TOKEN,
      logger: logger.child({ mod: 'lichess' }),
    });
    sources.push(
      new LichessTvSource({
        client,
        channels: env.LICHESS_TV_CHANNELS,
        logger: logger.child({ mod: 'lichess-tv' }),
      }),
    );
  }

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
