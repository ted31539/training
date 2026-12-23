import { test as base, expect, type Page } from '@playwright/test';
import { E2E_NOW } from '../../scripts/seed/constants.ts';
import { resetAndSeed } from './db.ts';

export interface DevUser {
  sub: string;
  name: string;
  picture?: string;
}

/** 以 devUser 的身分開啟 App；之後的登入由前端照正式流程走（見 05-architecture.md〈B4〉〈開發登入〉）。 */
async function loginAs(page: Page, user: DevUser, path = '/'): Promise<void> {
  await page.addInitScript((value) => window.localStorage.setItem('devUser', value), JSON.stringify(user));
  await page.goto(path);
}

export const test = base.extend<{ freshDb: void; loginAs: (user: DevUser, path?: string) => Promise<void> }>({
  freshDb: [
    async ({}, use) => {
      await resetAndSeed();
      await use();
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    await page.clock.install({ time: new Date(E2E_NOW) });
    await use(page);
  },
  // fixture 直接呼叫 API 時也帶固定時間
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'X-Dev-Now': new Date(E2E_NOW).toISOString() });
  },
  loginAs: async ({ page }, use) => {
    await use((user, path) => loginAs(page, user, path));
  },
});

export { expect };
