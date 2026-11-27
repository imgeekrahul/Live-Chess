/** Shared NDJSON streaming (KB 06 "Robust stream reading"). */

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message = `HTTP ${status}`) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** HTTP 429. Lichess asks clients to wait a full minute (KB 03). */
export class RateLimitedError extends HttpError {
  constructor() {
    super(429, 'rate limited (HTTP 429)');
    this.name = 'RateLimitedError';
  }
}

/** No bytes (not even a keep-alive newline) within the watchdog window. */
export class StreamStalledError extends Error {
  constructor(ms: number) {
    super(`stream stalled: no data for ${ms} ms`);
    this.name = 'StreamStalledError';
  }
}

export interface NdjsonOptions {
  signal: AbortSignal;
  stallMs: number;
  /** Called for lines that are not valid JSON (they are skipped). */
  onBadLine?: (line: string) => void;
}

export interface StreamOptions {
  signal: AbortSignal;
  /** Watchdog: abort if nothing arrives for this long. */
  stallMs: number;
}

/**
 * Opens a request via `open(signal)` and yields decoded text chunks as they arrive, with
 * the stall watchdog, 429 and HTTP error handling shared by every Lichess stream.
 */
export async function* streamText(
  open: (signal: AbortSignal) => Promise<Response>,
  { signal, stallMs }: StreamOptions,
): AsyncGenerator<string> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort(signal.reason);
  if (signal.aborted) onAbort();
  else signal.addEventListener('abort', onAbort, { once: true });

  let stalled = false;
  let timer: NodeJS.Timeout | undefined;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stalled = true;
      ctrl.abort();
    }, stallMs);
  };

  try {
    arm();
    const res = await open(ctrl.signal);
    if (res.status === 429) throw new RateLimitedError();
    if (!res.ok || !res.body) throw new HttpError(res.status);

    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      arm();
      const text = decoder.decode(chunk, { stream: true });
      if (text) yield text;
    }
    const rest = decoder.decode();
    if (rest) yield rest;
  } catch (err) {
    if (stalled) throw new StreamStalledError(stallMs);
    throw err;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
    ctrl.abort(); // release the connection if the consumer stopped early
  }
}

/**
 * Yields one parsed JSON value per line. Empty lines are keep-alives. Ends when the server
 * closes the stream.
 */
export async function* streamNdjson(
  open: (signal: AbortSignal) => Promise<Response>,
  { onBadLine, ...opts }: NdjsonOptions,
): AsyncGenerator<unknown> {
  let buf = '';
  const parse = function* (line: string) {
    if (!line) return;
    try {
      yield JSON.parse(line) as unknown;
    } catch {
      onBadLine?.(line);
    }
  };
  for await (const text of streamText(open, opts)) {
    buf += text;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      yield* parse(line);
    }
  }
  yield* parse(buf.trim());
}
