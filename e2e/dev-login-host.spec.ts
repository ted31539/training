import { SEED_SUBS } from '../scripts/seed/constants.ts';
import { expect, test } from './fixtures/index.ts';

/** 後端以 hostname 限制開發登入（05-architecture.md〈B4〉〈開發登入〉），Vite proxy 必須原樣轉送 Host。 */
test('開發登入經 Vite proxy：localhost 可用，從其他主機名稱連入被拒絕', async ({ request }) => {
  const login = (headers?: Record<string, string>) =>
    request.post('/api/auth/line', { data: { devUser: { sub: SEED_SUBS.coachA, name: '教練 A' } }, headers });

  expect((await login()).status()).toBe(200);
  const refused = await login({ Host: '192.168.1.10:5174' });
  expect(refused.status()).toBe(401);
  expect(await refused.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
});
