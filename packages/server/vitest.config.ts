import { defineConfig } from 'vitest/config';

// app/ is a separate frontend package with its own vitest config (jsdom
// environment) and its own `npm test` -- exclude it here so the root test
// run (Node environment, backend-only) doesn't pick up its browser-only tests.
export default defineConfig({
  test: {
    // The 0-500 ms wait of every request (requestJitter.ts) is for the running server, not for the tests.
    env: { APP_CORE_REQUEST_JITTER_MAX_MS: '0' },
    // At most 4 test workers: more slows the whole desktop (user order, 2026-12-11).
    maxWorkers: 4,
    exclude: ['**/node_modules/**', 'app/**'],
    server: {
      deps: {
        // The loader loads module backends with a native import(). Inlined through vite, the CJS bundle
        // `app-core-cli package` writes (dist-module/api-backend/backend.cjs) gets its default export
        // reshaped and would not mirror production.
        external: [/[\/]dist-module[\/]/],
      },
    },
  },
});
