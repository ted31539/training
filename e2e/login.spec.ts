/** 登入流程（07-test-plan.md〈各 Must 驗收條件〉C1、〈端對端測試（Playwright）〉必測流程「登入」「權限」）。 */
import type { Page } from '@playwright/test';
import { SEED_SUBS } from '../scripts/seed/constants.ts';
import { expect, test } from './fixtures/index.ts';

const coachA = { sub: SEED_SUBS.coachA, name: '教練 A' };
const coachB = { sub: SEED_SUBS.coachB, name: '教練 B' };
const both = { sub: SEED_SUBS.coachAndStudent, name: '教練兼學員' };
const student = { sub: SEED_SUBS.boundStudent, name: '小明' };

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const sessionToken = (page: Page) => page.evaluate(() => localStorage.getItem('sessionToken'));

/** 記下送到某個端點的 request 內容。 */
function recordRequests(page: Page, path: string): unknown[] {
  const bodies: unknown[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === path) bodies.push(request.postDataJSON());
  });
  return bodies;
}

test('C1-1 已核准教練登入後進入教練端首頁分頁，之後再開自動進入', async ({ page, loginAs }) => {
  const logins = recordRequests(page, '/api/auth/line');
  await loginAs(coachA);
  await expect(heading(page, '今日')).toBeVisible();
  await expect(page).toHaveURL(/\/coach$/);
  expect(logins).toHaveLength(1);

  await page.goto('/');
  await expect(heading(page, '今日')).toBeVisible();
  // 沿用上次的 session，沒有重新登入
  expect(logins).toHaveLength(1);
});

test('C1-2 未核准的帳號看到未核准畫面與 LINE 識別碼，可以複製', async ({ page, loginAs, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await loginAs({ sub: SEED_SUBS.unapproved, name: '未核准者' });
  await expect(heading(page, '尚未開通')).toBeVisible();
  await expect(page.getByText(SEED_SUBS.unapproved)).toBeVisible();

  await page.getByRole('button', { name: '複製識別碼' }).click();
  await expect(page.getByText('已複製')).toBeVisible();
  // WebKit 不允許測試讀剪貼簿
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SEED_SUBS.unapproved);
  }
});

test('C1-3 同時是教練與學員：選學員後，再開自動進入學員身分；從「我的」切換身分一定顯示清單', async ({
  page,
  loginAs,
  request,
}) => {
  await loginAs(both);
  await expect(heading(page, '選擇身分')).toBeVisible();
  await expect(page.getByRole('button', { name: '教練', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '教練 A 的學員' }).click();
  await expect(heading(page, '紀錄')).toBeVisible();

  // 沿用 session
  await page.goto('/');
  await expect(heading(page, '紀錄')).toBeVisible();
  // session 不見了也由伺服器記得上次的身分
  await page.evaluate(() => localStorage.removeItem('sessionToken'));
  await page.goto('/');
  await expect(heading(page, '紀錄')).toBeVisible();

  const oldToken = await sessionToken(page);
  await page.getByRole('link', { name: '我的' }).click();
  await page.getByRole('button', { name: '切換身分' }).click();
  await expect(heading(page, '選擇身分')).toBeVisible();
  await expect(page.getByRole('button', { name: '教練 A 的學員' })).toBeVisible();

  const loggedOut = page.waitForResponse('**/api/auth/logout');
  await page.getByRole('button', { name: '教練', exact: true }).click();
  await expect(heading(page, '今日')).toBeVisible();
  expect((await loggedOut).status()).toBe(204);
  expect(await sessionToken(page)).not.toBe(oldToken);
  const me = await request.get('/api/me', { headers: { Authorization: `Bearer ${oldToken}` } });
  expect(me.status()).toBe(401);
});

test('學員已停用：請聯絡教練，不顯示識別碼', async ({ page, loginAs }) => {
  await loginAs({ sub: SEED_SUBS.disabledStudent, name: '已停用學員' });
  await expect(page.getByText('帳號已停用，請聯絡教練')).toBeVisible();
  await expect(page.getByText(SEED_SUBS.disabledStudent)).toHaveCount(0);
});

test('教練端「更多」顯示 LINE 識別碼；學員端不顯示', async ({ page, loginAs }) => {
  await loginAs(coachA, '/coach/more');
  await expect(page.getByText(SEED_SUBS.coachA)).toBeVisible();

  await loginAs(student, '/student/me');
  await expect(heading(page, '我的')).toBeVisible();
  await expect(page.getByText(SEED_SUBS.boundStudent)).toHaveCount(0);
});

test('學員身分開教練網址，回到學員端首頁', async ({ page, loginAs }) => {
  await loginAs(student, '/coach/more');
  await expect(heading(page, '紀錄')).toBeVisible();
  await expect(page).toHaveURL(/\/student$/);
});

test('同一支手機換了 LINE 帳號：不沿用前一個人的 session', async ({ page, loginAs }) => {
  await loginAs(coachA, '/coach/more');
  await expect(page.getByText(SEED_SUBS.coachA)).toBeVisible();
  const oldToken = await sessionToken(page);

  await loginAs(coachB, '/coach/more');
  await expect(page.getByText(SEED_SUBS.coachB)).toBeVisible();
  expect(await sessionToken(page)).not.toBe(oldToken);
});

test('session 失效時自動重新登入一次，畫面照常進入', async ({ page, loginAs }) => {
  await loginAs(coachA);
  await expect(heading(page, '今日')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('sessionToken', 'invalid'));

  const logins = recordRequests(page, '/api/auth/line');
  await page.goto('/');
  await expect(heading(page, '今日')).toBeVisible();
  expect(logins).toHaveLength(1);
  expect(await sessionToken(page)).not.toBe('invalid');
});

test('登入被拒（401）：顯示錯誤頁，不會無限重試', async ({ page, loginAs }) => {
  const logins = recordRequests(page, '/api/auth/line');
  await page.route('**/api/auth/line', (route) =>
    route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: '登入失敗，請重新開啟' } } }),
  );
  await loginAs(coachA);
  await expect(page.getByRole('alert')).toHaveText('無法登入，請稍後再開啟');
  await page.waitForLoadState('networkidle');
  expect(logins).toHaveLength(1);
});

test('伺服器錯誤：顯示代碼', async ({ page, loginAs }) => {
  await page.route('**/api/auth/line', (route) =>
    route.fulfill({
      status: 500,
      json: { error: { code: 'INTERNAL', message: '發生錯誤', details: { requestId: 'request-1' } } },
    }),
  );
  await loginAs(coachA);
  await expect(page.getByRole('alert')).toHaveText('發生錯誤（代碼 request-1）');
});

test('邀請碼送到伺服器後就從網址清除，也不留在瀏覽器儲存空間', async ({ page, loginAs }) => {
  const logins = recordRequests(page, '/api/auth/line');
  await loginAs(coachA, '/?invite=secret-invite');
  await expect(heading(page, '今日')).toBeVisible();
  expect(logins).toEqual([expect.objectContaining({ inviteToken: 'secret-invite' })]);
  expect(page.url()).not.toContain('invite');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('secret-invite');
});

test('隱私說明不需登入就能開；未核准頁有入口', async ({ page, loginAs }) => {
  const logins = recordRequests(page, '/api/auth/line');
  await loginAs({ sub: SEED_SUBS.unapproved, name: '未核准者' }, '/privacy');
  await expect(heading(page, '隱私說明')).toBeVisible();
  expect(logins).toHaveLength(0);

  await page.goto('/');
  await page.getByRole('link', { name: '隱私說明' }).click();
  await expect(heading(page, '隱私說明')).toBeVisible();
});

test('檔案載入失敗（vite:preloadError）：只重新載入一次', async ({ page, loginAs }) => {
  await loginAs(coachA);
  await expect(heading(page, '今日')).toBeVisible();
  const fail = () => window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));

  const reloaded = page.waitForEvent('load');
  await page.evaluate(fail);
  await reloaded;
  await expect(heading(page, '今日')).toBeVisible();

  let loads = 0;
  page.on('load', () => (loads += 1));
  await page.evaluate(fail);
  await page.waitForLoadState('networkidle');
  expect(loads).toBe(0);
});

test('伺服器已換新版：回應的 X-Build-Id 不同時重新載入一次，不會一直重載', async ({ page, loginAs }) => {
  let loads = 0;
  page.on('load', () => (loads += 1));
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'x-build-id': '20270101000000abcdefg' } });
  });
  await loginAs(coachA);
  await expect.poll(() => loads).toBe(2);
  await expect(heading(page, '今日')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(loads).toBe(2);
});
