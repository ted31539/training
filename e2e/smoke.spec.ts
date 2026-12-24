import { expect, test } from './fixtures/index.ts';

test('首頁載入', async ({ page }) => {
  const violations: string[] = [];
  await page.exposeFunction('reportCspViolation', (detail: string) => violations.push(detail));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      void (window as unknown as { reportCspViolation: (d: string) => void }).reportCspViolation(
        `${event.violatedDirective} ${event.blockedURI}`,
      );
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: '教練紀錄' })).toBeVisible();
  await expect(page.getByText('伺服器連線正常')).toBeVisible();
  expect(violations).toEqual([]);
});

test('/api/healthz', async ({ request }) => {
  const response = await request.get('/api/healthz');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true, authMode: 'dev', varsProfile: 'e2e' });
});

test('wrangler dev 經 Hyperdrive 連得到本機資料庫', async ({ request }) => {
  const response = await request.get('/api/healthz?db=1', {
    headers: { 'X-Health-Token': 'e2e-only-health-token' },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()['x-build-id']).toBe('dev');
  expect(await response.json()).toMatchObject({ db: true });
});
