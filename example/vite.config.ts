/**
 * wonderful-gtm · example app config: the library is read straight from ../src
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // Longer names first, so "wonderful-gtm/core" is not caught by "wonderful-gtm".
      { find: /^wonderful-gtm\/core$/, replacement: fileURLToPath(new URL('../src/core/index.ts', import.meta.url)) },
      { find: /^wonderful-gtm\/server$/, replacement: fileURLToPath(new URL('../src/server.ts', import.meta.url)) },
      { find: /^wonderful-gtm$/, replacement: fileURLToPath(new URL('../src/index.ts', import.meta.url)) },
    ],
  },
  server: { port: 5183 },
});
