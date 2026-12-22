import { test as base, expect, type Page } from '@playwright/test';
import { E2E_NOW } from '../../scripts/seed/constants.ts';
import { resetAndSeed } from './db.ts';

export interface DevUser {
  sub: string;
  name: string;
  picture?: string;
}

/** 登入 fixture 骨架：只寫 localStorage.devUser；實際登入流程在階段 1 驗證。 */
async function loginAs(page: Page, user: DevUser): Promise<void> {
  await page.addInitScript((value) => window.localStorage.setItem('devUser', value), JSON.stringify(user));
}

export const test = base.extend<{ freshDb: void; loginAs: (user: DevUser) => Promise<void> }>({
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
    await use((user) => loginAs(page, user));
  },
});

export { expect };
