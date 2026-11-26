import { APP_NAME } from '../lib/config.ts';

export function AboutPage() {
  return (
    <article className="max-w-prose space-y-4">
      <h1 className="text-lg font-semibold">About {APP_NAME}</h1>
      <p>
        {APP_NAME} is a calm place to watch live chess: top tournaments and featured games, with
        nothing else in the way.
      </p>
      <h2 className="font-semibold">Data sources</h2>
      <p>
        Live games and tournament broadcasts come from the free{' '}
        <a className="underline" href="https://lichess.org/api" target="_blank" rel="noreferrer">
          lichess.org API
        </a>
        . Lichess is a free, open-source, non-profit chess server.
      </p>
      <h2 className="font-semibold">Engine</h2>
      <p>
        The optional evaluation bar runs{' '}
        <a className="underline" href="https://stockfishchess.org" target="_blank" rel="noreferrer">
          Stockfish
        </a>{' '}
        in your browser, using the{' '}
        <a
          className="underline"
          href="https://github.com/nmrugg/stockfish.js"
          target="_blank"
          rel="noreferrer"
        >
          stockfish.js
        </a>{' '}
        WebAssembly build (version 19, lite). Stockfish is free software under the{' '}
        <a className="underline" href="/engine/COPYING.txt">
          GNU General Public License v3
        </a>
        ; it is served unmodified as a separate file, and its source code is available from the
        links above.
      </p>
    </article>
  );
}
