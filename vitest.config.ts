import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // 本機也不允許 .only（見 CLAUDE.md〈規範〉保護測試）
    allowOnly: false,
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts', 'packages/**/*.test.ts', 'apps/**/*.test.ts'],
          exclude: ['**/node_modules/**', '**/*.db.test.ts'],
        },
      },
      {
        // 需要 Postgres：本機用 Testcontainers，CI 用 TEST_DATABASE_URL
        test: {
          name: 'db',
          include: ['test/integration/**/*.db.test.ts', 'apps/api/test/**/*.db.test.ts'],
          globalSetup: ['test/db/global-setup.ts'],
          setupFiles: ['test/db/setup.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
