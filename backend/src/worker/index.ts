import type { Logger } from '../config/logger.ts';
import type { StoreBundle } from '../store/index.ts';

export interface Worker {
  stop(): Promise<void>;
}

/** Ingestion worker. Source adapters (replay, Lichess TV) arrive in Phase 1. */
export async function startWorker(_deps: StoreBundle, logger: Logger): Promise<Worker> {
  logger.info('worker started (no source adapters yet)');
  return {
    async stop() {
      logger.info('worker stopped');
    },
  };
}
