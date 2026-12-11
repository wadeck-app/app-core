import { defineConfig } from 'vitest/config';

// Dedicated config for running .violations/ rule tests from the repo root --
// packages/server/vitest.config.ts only covers that package's own tests.
export default defineConfig({
  test: {
    // At most 4 test workers: more slows the whole desktop (user order, 2026-12-11).
    maxWorkers: 4,
    include: ['.violations/**/*.test.ts'],
  },
});
