import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from '../config/logger.ts';

export interface SuperviseOptions {
  signal: AbortSignal;
  logger: Logger;
  minDelayMs?: number;
  maxDelayMs?: number;
  /** A run lasting at least this long resets the backoff. */
  healthyAfterMs?: number;
  random?: () => number;
}

/** Exponential backoff with jitter: base·2^attempt, capped, scaled into [50%, 100%]. */
export function backoffDelay(attempt: number, min: number, max: number, random: number): number {
  const base = Math.min(max, min * 2 ** attempt);
  return Math.round(base * (0.5 + random * 0.5));
}

/**
 * Runs `task` until it returns 'done' or the signal aborts, reconnecting with
 * exponential backoff + jitter (1 s … 60 s) on errors or unexpected stream ends (KB 06).
 */
export async function supervise(
  name: string,
  task: (signal: AbortSignal) => Promise<'done' | void>,
  {
    signal,
    logger,
    minDelayMs = 1000,
    maxDelayMs = 60_000,
    healthyAfterMs = 30_000,
    random = Math.random,
  }: SuperviseOptions,
): Promise<void> {
  let attempt = 0;
  while (!signal.aborted) {
    const started = Date.now();
    try {
      if ((await task(signal)) === 'done') return;
      logger.info({ task: name }, 'stream ended, reconnecting');
    } catch (err) {
      if (signal.aborted) return;
      logger.warn({ task: name, err }, 'stream failed, reconnecting');
    }
    if (Date.now() - started >= healthyAfterMs) attempt = 0;
    const delay = backoffDelay(attempt++, minDelayMs, maxDelayMs, random());
    try {
      await sleep(delay, undefined, { signal });
    } catch {
      return; // aborted while waiting
    }
  }
}
