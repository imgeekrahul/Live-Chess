import { useSyncExternalStore } from 'react';

/**
 * One shared interval for every running clock on the page, instead of one timer each.
 * The interval only runs while something is subscribed.
 */
const TICK_MS = 100;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let now = Date.now();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      for (const l of listeners) l();
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

const noopSubscribe = () => () => {};
// Snapshots must be stable between ticks, so this returns the last tick, not Date.now().
const getNow = () => now;

/**
 * Current time, re-rendering every 100 ms while `enabled`. When disabled the value is stale,
 * which is fine for its only use: a stopped clock ignores the time.
 */
export function useNow(enabled: boolean): number {
  return useSyncExternalStore(enabled ? subscribe : noopSubscribe, getNow);
}
