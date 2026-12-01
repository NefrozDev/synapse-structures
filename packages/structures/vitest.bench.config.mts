import { defineConfig } from 'vitest/config';

// Benchmarks are not tests: they run only through `nx run structures:bench`, never in CI.
export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/packages/structures-bench',
  test: {
    name: 'structures-bench',
    watch: false,
    environment: 'node',
    include: ['bench/**/*.bench.ts'],
    // A 100 000 element workload is slow on purpose; the default 5 s is too tight.
    testTimeout: 120_000,
  },
});
