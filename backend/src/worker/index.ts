import { APP_NAME, DOCS, SETTINGS_CHANNEL, type WorkerStatus } from '@chess/shared';
import type { Env } from '../config/env.ts';
import type { Logger } from '../config/logger.ts';
import { LichessBroadcastSource } from '../sources/lichessBroadcast.ts';
import { LichessClient } from '../sources/lichessClient.ts';
import { LichessTvSource } from '../sources/lichessTv.ts';
import { DEFAULT_FIXTURES, ReplaySource } from '../sources/replay.ts';
import type { Source } from '../sources/types.ts';
import type { StoreBundle } from '../store/index.ts';
import { Ingestor } from './ingestor.ts';
import { LeaderElection } from './leader.ts';

export interface Worker {
  stop(): Promise<void>;
}

type WorkerEnv = Pick<
  Env,
  | 'REPLAY_ENABLED'
  | 'REPLAY_INTERVAL_MS'
  | 'LICHESS_TV_ENABLED'
  | 'LICHESS_TV_CHANNELS'
  | 'LICHESS_BROADCAST_ENABLED'
  | 'LICHESS_BROADCAST_MIN_TIER'
  | 'LICHESS_BROADCAST_MAX_ROUNDS'
  | 'LICHESS_BASE_URL'
  | 'LICHESS_TOKEN'
  | 'LICHESS_CONTACT'
>;

export const userAgent = (contact?: string) => `${APP_NAME}/0.1${contact ? ` (+${contact})` : ''}`;

/** Ingestor + every enabled source. Started by the leader only in Redis mode. */
export async function startSources(
  { store, pubsub }: Pick<StoreBundle, 'store' | 'pubsub'>,
  env: WorkerEnv,
  logger: Logger,
): Promise<Worker> {
  const ingestor = new Ingestor({ store, pubsub, logger: logger.child({ mod: 'ingestor' }) });
  const sources: Source[] = [];

  // One client for all Lichess sources, so a 429 pauses every request (KB 03).
  const lichess =
    env.LICHESS_TV_ENABLED || env.LICHESS_BROADCAST_ENABLED
      ? new LichessClient({
          baseUrl: env.LICHESS_BASE_URL,
          userAgent: userAgent(env.LICHESS_CONTACT),
          token: env.LICHESS_TOKEN,
          logger: logger.child({ mod: 'lichess' }),
        })
      : undefined;

  let broadcast: LichessBroadcastSource | undefined;
  if (lichess && env.LICHESS_BROADCAST_ENABLED) {
    sources.push(
      (broadcast = new LichessBroadcastSource({
        client: lichess,
        minTier: env.LICHESS_BROADCAST_MIN_TIER,
        maxRounds: env.LICHESS_BROADCAST_MAX_ROUNDS,
        logger: logger.child({ mod: 'lichess-broadcast' }),
      })),
    );
  }

  if (lichess && env.LICHESS_TV_ENABLED) {
    sources.push(
      new LichessTvSource({
        client: lichess,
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
  logger.info({ sources: sources.map((s) => s.name) }, 'sources started');

  // Admin changes (API → bus) make the broadcast source re-poll at once (KB 16, D-86).
  const unsubscribe = await pubsub.subscribe(SETTINGS_CHANNEL, () => broadcast?.requestPoll());

  // Heartbeat for the admin's worker box.
  const writeStatus = () => {
    const status: WorkerStatus = {
      openStreams: lichess?.openStreams ?? 0,
      maxStreams: lichess?.maxStreams ?? 0,
      followedRounds: broadcast?.roundIds ?? [],
      at: new Date().toISOString(),
    };
    void store.setDoc(DOCS.workerStatus, status, { ttlMs: 90_000 }).catch((err: unknown) => {
      logger.warn({ err }, 'failed to write worker status');
    });
  };
  writeStatus();
  const statusTimer = setInterval(writeStatus, 30_000);

  return {
    async stop() {
      clearInterval(statusTimer);
      await unsubscribe();
      await Promise.all(sources.map((s) => s.stop()));
      await ingestor.stop();
      logger.info('sources stopped');
    },
  };
}

/**
 * Memory mode: run the sources directly (single process). Redis mode: run them only while
 * this instance holds the `worker:leader` lock (KB 06), so two workers never double-ingest.
 */
export async function startWorker(
  bundle: StoreBundle,
  env: WorkerEnv,
  logger: Logger,
): Promise<Worker> {
  if (bundle.kind === 'memory') return startSources(bundle, env, logger);

  let running: Worker | undefined;
  const election = new LeaderElection({
    redis: bundle.redis,
    key: bundle.keys.leader,
    logger: logger.child({ mod: 'leader' }),
    onElected: async () => {
      running = await startSources(bundle, env, logger);
    },
    onDemoted: async () => {
      await running?.stop();
      running = undefined;
    },
  });
  await election.start();
  if (!election.isLeader) logger.info('another worker holds the leader lock; standing by');
  return { stop: () => election.stop() };
}
