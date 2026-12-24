import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { readEnvFile } from './scripts/lib/env-file.ts';

// 本機從根目錄 .env、CI 從環境變數讀
const e2eDatabaseUrl =
  readEnvFile(join(import.meta.dirname, '.env'))?.DATABASE_URL_E2E ?? process.env.DATABASE_URL_E2E;
if (!e2eDatabaseUrl) throw new Error('缺少 DATABASE_URL_E2E（見 .env.example）');
process.env.DB_ENV = 'e2e';
process.env.DATABASE_URL_E2E = e2eDatabaseUrl;

const viewport = { width: 390, height: 844 };
const chromium = { ...devices['Pixel 7'], viewport };
const webkit = { ...devices['iPhone 14'], viewport };

const wrangler = (port: number, inspector: number, state: string) =>
  `pnpm --filter @coach/api exec wrangler dev --port ${port} --inspector-port ${inspector} --persist-to .wrangler/${state} --env-file .env.e2e`;
const serverEnv = { CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: e2eDatabaseUrl };
const server = { reuseExistingServer: false, env: serverEnv, timeout: 120_000 };

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  // 本機也不允許 .only（見 CLAUDE.md〈規範〉保護測試）
  forbidOnly: true,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { timezoneId: 'Asia/Taipei', locale: 'zh-TW', trace: 'retain-on-failure' },
  projects: [
    { name: 'dev-chromium', use: { ...chromium, baseURL: 'http://localhost:5174' }, testIgnore: /offline\.spec\.ts/ },
    {
      // WebKit 只跑冒煙與關鍵流程（登入、課後流程）
      name: 'dev-webkit',
      use: { ...webkit, baseURL: 'http://localhost:5174' },
      testMatch: /(smoke|login|after-class)\.spec\.ts/,
    },
    { name: 'built-chromium', use: { ...chromium, baseURL: 'http://localhost:8789' }, testMatch: /(smoke|offline)\.spec\.ts/ },
    { name: 'built-webkit', use: { ...webkit, baseURL: 'http://localhost:8789' }, testMatch: /smoke\.spec\.ts/ },
  ],
  webServer: [
    { ...server, command: wrangler(8788, 9230, 'e2e-dev'), url: 'http://localhost:8788/api/healthz' },
    {
      ...server,
      command: 'pnpm --filter @coach/web exec vite --port 5174 --strictPort --mode e2e',
      env: { ...serverEnv, API_PORT: '8788' },
      url: 'http://localhost:5174',
    },
    {
      ...server,
      command: `pnpm --filter @coach/web exec vite build --mode e2e && ${wrangler(8789, 9231, 'e2e-built')}`,
      url: 'http://localhost:8789/api/healthz',
    },
  ],
});
