import { defineConfig } from 'vitest/config';

// `pnpm test`      : code-only tests, never calls an LLM.
// `pnpm test:live` : only *.live.test.ts, calls the real LLM for one step each.
const live = process.env.LIVE_LLM === '1';

export default defineConfig({
  test: {
    include: live ? ['src/**/*.live.test.ts'] : ['src/**/*.test.ts', 'eval/**/*.test.ts', 'web/src/**/*.test.ts'],
    exclude: live ? ['node_modules/**'] : ['node_modules/**', 'src/**/*.live.test.ts'],
    passWithNoTests: true,
    // Live tests print their measurements; show console output even when they pass.
    // The provider account allows one request at a time, so live test files must not run side by side.
    ...(live ? { silent: false, fileParallelism: false } : {}),
  },
});
