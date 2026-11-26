import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeaderElection } from './leader.ts';

const client = () => new RedisMock() as unknown as Redis;
const logger = pino({ level: 'silent' });
const KEY = 'worker:leader';

function candidate(id: string, ttlMs = 1_000) {
  const onElected = vi.fn(async () => {});
  const onDemoted = vi.fn(async () => {});
  const redis = client();
  const election = new LeaderElection({
    redis,
    key: KEY,
    logger,
    ttlMs,
    renewMs: 60_000, // ticks are driven by the test
    instanceId: id,
    onElected,
    onDemoted,
  });
  return { election, onElected, onDemoted, redis };
}

beforeEach(async () => {
  await client().flushall();
});

describe('LeaderElection', () => {
  it('elects exactly one of two workers', async () => {
    const a = candidate('a');
    const b = candidate('b');
    await a.election.tick();
    await b.election.tick();
    expect(a.election.isLeader).toBe(true);
    expect(b.election.isLeader).toBe(false);
    expect(a.onElected).toHaveBeenCalledOnce();
    expect(b.onElected).not.toHaveBeenCalled();
    expect(await client().get(KEY)).toBe('a');
  });

  it('renews its own lock', async () => {
    const a = candidate('a', 5_000);
    await a.election.tick();
    await client().pexpire(KEY, 100);
    await a.election.tick();
    expect(await client().pttl(KEY)).toBeGreaterThan(4_000);
    expect(a.onElected).toHaveBeenCalledOnce();
  });

  it('steps down when the lock was taken over, and the standby takes over after release', async () => {
    const a = candidate('a');
    const b = candidate('b');
    await a.election.tick();
    await client().set(KEY, 'someone-else');
    await a.election.tick();
    expect(a.election.isLeader).toBe(false);
    expect(a.onDemoted).toHaveBeenCalledOnce();

    await client().del(KEY);
    await b.election.tick();
    expect(b.election.isLeader).toBe(true);
  });

  it('releases the lock on stop so a standby can lead immediately', async () => {
    const a = candidate('a');
    const b = candidate('b');
    await a.election.tick();
    await a.election.stop();
    expect(a.onDemoted).toHaveBeenCalledOnce();
    expect(await client().get(KEY)).toBeNull();
    await b.election.tick();
    expect(b.election.isLeader).toBe(true);
  });

  it('never deletes a lock owned by someone else', async () => {
    const a = candidate('a');
    await client().set(KEY, 'other');
    await a.election.stop();
    expect(await client().get(KEY)).toBe('other');
  });

  it('steps down if Redis fails during renewal', async () => {
    const a = candidate('a');
    await a.election.tick();
    // Simulate an outage on this worker's connection.
    a.redis.eval = vi.fn().mockRejectedValueOnce(new Error('down')) as unknown as Redis['eval'];
    await a.election.tick();
    expect(a.election.isLeader).toBe(false);
    expect(a.onDemoted).toHaveBeenCalledOnce();
  });
});
