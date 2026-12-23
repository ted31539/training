/** 預設拒絕（05-architecture.md〈B4. 登入與授權〉）：新路由忘了設定權限時，也要先有 session。 */
import { expect, test } from 'vitest';
import { app } from '../src/app.ts';

const env = { APP_ENV: 'local', AUTH_MODE: 'dev', TOKEN_MAC_KEY: 'test-only-key' } as unknown as Env;

test('沒有特別宣告的新路由，沒有 session 一律 401', async () => {
  let reached = false;
  // 路由要在第一次請求前註冊，所以這個測試獨立一個檔案
  app.get('/forgotten', (c) => {
    reached = true;
    return c.text('leak');
  });

  const response = await app.request('http://localhost/api/forgotten', {}, env);
  expect(response.status).toBe(401);
  expect(reached).toBe(false);
});
