import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // At most 4 test workers: more slows the whole desktop (user order, 2026-12-11).
    maxWorkers: 4,
    exclude: ['**/node_modules/**'],
  },
});
