import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Logger } from '../config/logger.ts';

// Renew/release only if we still own the lock (compare-and-set), so a slow instance can
// never extend or delete a lock that has passed to someone else.
const RENEW = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

export interface LeaderOptions {
  redis: Redis;
  key: string;
  logger: Logger;
  /** Lock lifetime; renewed every `renewMs` (KB 06: 15 s / 5 s). */
  ttlMs?: number;
  renewMs?: number;
  onElected: () => Promise<void>;
  onDemoted: () => Promise<void>;
  instanceId?: string;
}

/**
 * Single-worker leader election (KB 06 "Leader election"): `SET key id NX PX ttl`, renewed
 * while held. Only the leader runs the sources, so a deploy or a second worker never opens
 * duplicate upstream streams. Transitions are serialized; if Redis is unreachable during a
 * renewal the leader steps down rather than risk two leaders.
 */
export class LeaderElection {
  readonly id: string;
  readonly #o: Required<Omit<LeaderOptions, 'instanceId'>>;
  #leader = false;
  #timer: NodeJS.Timeout | undefined;
  #chain: Promise<void> = Promise.resolve();
  #stopped = false;

  constructor(options: LeaderOptions) {
    this.id = options.instanceId ?? randomUUID();
    this.#o = { ttlMs: 15_000, renewMs: 5_000, ...options };
  }

  get isLeader(): boolean {
    return this.#leader;
  }

  /** Try now, then keep trying/renewing every `renewMs`. */
  async start(): Promise<void> {
    await this.tick();
    this.#timer = setInterval(() => void this.tick(), this.#o.renewMs);
  }

  /** One election round (exposed for tests). */
  tick(): Promise<void> {
    this.#chain = this.#chain
      .then(() => this.#round())
      .catch((err: unknown) => {
        this.#o.logger.error({ err }, 'leader election round failed');
      });
    return this.#chain;
  }

  /** Step down, stop the sources and release the lock (graceful shutdown). */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearInterval(this.#timer);
    this.#chain = this.#chain.then(async () => {
      if (this.#leader) await this.#demote('shutdown');
      await this.#o.redis.eval(RELEASE, 1, this.#o.key, this.id).catch(() => {});
    });
    await this.#chain;
  }

  async #round(): Promise<void> {
    if (this.#stopped) return;
    const { redis, key, ttlMs } = this.#o;
    let held: boolean;
    try {
      held = this.#leader
        ? (await redis.eval(RENEW, 1, key, this.id, ttlMs)) === 1
        : (await redis.set(key, this.id, 'PX', ttlMs, 'NX')) === 'OK';
    } catch (err) {
      this.#o.logger.warn({ err }, 'leader lock check failed');
      held = false;
    }
    if (held && !this.#leader) {
      this.#leader = true;
      this.#o.logger.info({ instanceId: this.id }, 'elected worker leader');
      await this.#o.onElected();
    } else if (!held && this.#leader) {
      await this.#demote('lock lost');
    }
  }

  async #demote(reason: string): Promise<void> {
    this.#leader = false;
    this.#o.logger.warn({ instanceId: this.id, reason }, 'no longer worker leader');
    await this.#o.onDemoted();
  }
}
