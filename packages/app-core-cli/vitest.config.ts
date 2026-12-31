import { defineConfig } from 'vitest/config';

export default defineConfig({
  // `#<folder>/*.js` imports of package.json: the sources (condition "source"), not dist. Both keys: with only resolve.conditions, `#` imports resolve to dist and modules are duplicated.
  resolve: { conditions: ['source'] },
  ssr: { resolve: { conditions: ['source'] } },
  test: {
    // At most 2 local test workers: more slows the whole desktop (user order 2026-12-11; rule shared/test-workers-capped).
    maxWorkers: process.env.CI ? undefined : 2,
    exclude: ['**/node_modules/**'],
    // Subprocess and real-server tests run in parallel files, next to the other sessions of this desktop: the 5 s default, then 30 s, timed out (a different test each run, each passing alone).
    testTimeout: 60_000,
    // Cleanup hooks of tests that package a module and copy it (node_modules copies): 10 s default timed out on this desktop.
    hookTimeout: 60_000,
    server: {
      deps: {
        // The server loads module backends with a native import(); inlined through vite, a CJS bundle's
        // default export is reshaped and the packaged-module end-to-end test would not mirror production.
        external: [/[\/]packages[\/]server[\/]dist[\/]/],
      },
    },
  },
});
