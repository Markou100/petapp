import { defineConfig } from 'vitest/config';

// Timing runs against a database filled to a realistic size. Not part of `npm test`.
export default defineConfig({
  test: { globals: true, fileParallelism: false, include: ['bench/**/*.bench.ts'], setupFiles: ['test/setup.ts'], testTimeout: 600_000, hookTimeout: 600_000 },
});
