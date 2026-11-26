import { defineConfig } from 'vitest/config';
import { defaultServerConditions } from 'vite';

export default defineConfig({
  resolve: { conditions: ['@chess/source', ...defaultServerConditions] },
  ssr: { resolve: { conditions: ['@chess/source', ...defaultServerConditions] } },
  test: { environment: 'node' },
});
