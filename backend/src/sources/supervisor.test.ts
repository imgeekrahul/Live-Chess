import { describe, expect, it, vi } from 'vitest';
import { pino } from 'pino';
import { backoffDelay, supervise } from './supervisor.ts';

const logger = pino({ level: 'silent' });

describe('backoffDelay', () => {
  it('doubles from the minimum up to the cap, with jitter in [50%, 100%]', () => {
    expect([0, 1, 2, 3].map((a) => backoffDelay(a, 1000, 60_000, 1))).toEqual([
      1000, 2000, 4000, 8000,
    ]);
    expect(backoffDelay(10, 1000, 60_000, 1)).toBe(60_000);
    expect(backoffDelay(2, 1000, 60_000, 0)).toBe(2000);
  });
});

describe('supervise', () => {
  it('retries failures until the task reports done', async () => {
    const task = vi
      .fn<() => Promise<'done' | void>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined) // stream ended → reconnect
      .mockResolvedValueOnce('done');
    await supervise('t', task, { signal: new AbortController().signal, logger, minDelayMs: 1 });
    expect(task).toHaveBeenCalledTimes(3);
  });

  it('stops promptly when aborted during backoff', async () => {
    const ctrl = new AbortController();
    const task = vi.fn(async () => {
      throw new Error('down');
    });
    const run = supervise('t', task, { signal: ctrl.signal, logger, minDelayMs: 60_000 });
    await new Promise((r) => setTimeout(r, 10));
    ctrl.abort();
    await run;
    expect(task).toHaveBeenCalledOnce();
  });
});
