import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Serves the Stockfish engine as separate, unmodified files under /engine/ (D-61):
 * from node_modules in dev, emitted as build assets in production. Never bundled with our code.
 */
export const ENGINE_FILES = {
  'stockfish-19-lite-single.js': 'text/javascript',
  'stockfish-19-lite-single.wasm': 'application/wasm',
  'COPYING.txt': 'text/plain; charset=utf-8',
} as const;

const SOURCE_NAME: Record<string, string> = { 'COPYING.txt': '../Copying.txt' };

function engineDir(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve('stockfish/package.json')), 'bin');
}

const read = (name: string) => readFileSync(join(engineDir(), SOURCE_NAME[name] ?? name));

export function stockfishEngine(): Plugin {
  return {
    name: 'liveboard:stockfish-engine',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.match(/^\/engine\/([^?]+)/)?.[1];
        if (!name || !(name in ENGINE_FILES)) return next();
        res.setHeader('content-type', ENGINE_FILES[name as keyof typeof ENGINE_FILES]);
        res.end(read(name));
      });
    },
    generateBundle() {
      for (const name of Object.keys(ENGINE_FILES)) {
        this.emitFile({ type: 'asset', fileName: `engine/${name}`, source: read(name) });
      }
    },
  };
}
