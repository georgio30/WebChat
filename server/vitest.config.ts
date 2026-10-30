import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests use their own database, created and wiped by the test setup
    env: { NODE_ENV: 'test', DB_NAME: 'web_chat_test' },
    globalSetup: './tests/globalSetup.ts',
    // Files share one database, so run them one at a time
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
