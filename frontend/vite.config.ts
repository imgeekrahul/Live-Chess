import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';
import { stockfishEngine } from './engine.plugin.ts';

const backend = 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss(), stockfishEngine()],
  // Resolve @chess/shared straight from its TypeScript source (no build step in dev).
  resolve: { conditions: ['@chess/source', ...defaultClientConditions] },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in dev: the app calls /api, /health and /socket.io on the Vite server.
    proxy: {
      '/api': backend,
      '/health': backend,
      '/socket.io': { target: backend, ws: true },
    },
  },
});
