import { describe, expect, it, vi } from 'vitest';
import { HttpError, RateLimitedError, StreamStalledError, streamNdjson } from './ndjson.ts';

const enc = new TextEncoder();

/** A Response whose body emits the given chunks, optionally then hanging. */
function body(chunks: string[], { hang = false } = {}) {
  return (signal: AbortSignal) =>
    Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            for (const ch of chunks) c.enqueue(enc.encode(ch));
            if (!hang) c.close();
            signal.addEventListener('abort', () => c.error(signal.reason));
          },
        }),
      ),
    );
}

async function collect(it: AsyncGenerator<unknown>) {
  const out: unknown[] = [];
  for await (const v of it) out.push(v);
  return out;
}

const opts = () => ({ signal: new AbortController().signal, stallMs: 1000 });

describe('streamNdjson', () => {
  it('reassembles lines split across chunks and skips keep-alives', async () => {
    const out = await collect(
      streamNdjson(body(['{"a":', '1}\n\n', '\n{"b":2}\n{"c"', ':3}']), opts()),
    );
    expect(out).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });

  it('skips and reports invalid JSON lines', async () => {
    const onBadLine = vi.fn();
    const out = await collect(
      streamNdjson(body(['{"a":1}\nnot json\n{"b":2}\n']), { ...opts(), onBadLine }),
    );
    expect(out).toEqual([{ a: 1 }, { b: 2 }]);
    expect(onBadLine).toHaveBeenCalledWith('not json');
  });

  it('throws RateLimitedError on 429 and HttpError on other failures', async () => {
    const status = (s: number) => () => Promise.resolve(new Response('', { status: s }));
    await expect(collect(streamNdjson(status(429), opts()))).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    await expect(collect(streamNdjson(status(404), opts()))).rejects.toMatchObject({ status: 404 });
    await expect(collect(streamNdjson(status(500), opts()))).rejects.toBeInstanceOf(HttpError);
  });

  it('aborts with StreamStalledError when nothing arrives within the watchdog window', async () => {
    const it = streamNdjson(body(['{"a":1}\n'], { hang: true }), {
      signal: new AbortController().signal,
      stallMs: 50,
    });
    await expect(collect(it)).rejects.toBeInstanceOf(StreamStalledError);
  });

  it('stops when the caller aborts', async () => {
    const ctrl = new AbortController();
    const it = streamNdjson(body(['{"a":1}\n'], { hang: true }), {
      signal: ctrl.signal,
      stallMs: 5000,
    });
    const first = await it.next();
    expect(first.value).toEqual({ a: 1 });
    ctrl.abort();
    await expect(it.next()).rejects.toBeDefined();
  });
});
