import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['scripts/front/**/*.test.mjs'],
    root: new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    maxWorkers: 2,
  },
});
