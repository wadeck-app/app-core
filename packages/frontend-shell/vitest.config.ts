import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Like the dev server: no build id, the shell checks no update (shellFreshness.ts).
  define: { __SHELL_BUILD_ID__: JSON.stringify('') },
  test: {
    // At most 4 test workers: more slows the whole desktop (user order, 2026-12-11).
    maxWorkers: 4,
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testing/test-setup.ts'],
  },
});
