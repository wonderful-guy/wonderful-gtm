/**
 * wonderful-gtm · build config (ESM + CJS + type declarations)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { defineConfig } from 'tsup';

const shared = {
  format: ['esm', 'cjs'] as const,
  dts: true,
  sourcemap: true,
  target: 'es2020',
  external: ['react', 'react/jsx-runtime'],
};

/*
 * Two builds, three entry points:
 *
 *   wonderful-gtm          dist/index.*    React client entry, starts with 'use client'
 *   wonderful-gtm/core     dist/core.*     plain JS, no React import
 *   wonderful-gtm/server   dist/server.*   server-safe helpers, no hooks, no DOM
 *
 * The client entry is built on its own so the 'use client' banner lands only there.
 * `dist` is emptied by the `build` script, not by tsup: the two builds run side by side
 * and `clean` in one of them could delete the files of the other.
 *
 * Each bundle carries its own copy of the core code. That is safe because all runtime
 * state lives on one object on `window` (see src/core/state.ts), not in module scope.
 */
export default defineConfig([
  {
    ...shared,
    format: [...shared.format],
    entry: { index: 'src/index.ts' },
    // Bundlers strip module directives, so put it back as a banner. Next.js needs it.
    banner: { js: "'use client';" },
  },
  {
    ...shared,
    format: [...shared.format],
    entry: { core: 'src/core/index.ts', server: 'src/server.ts' },
  },
]);
