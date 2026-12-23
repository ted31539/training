/** 測試後門只在本地可用（07-test-plan.md〈P2. 測試要求〉、05-architecture.md〈B4. 登入與授權〉開發登入與伺服器時間）。 */
import { describe, expect, test } from 'vitest';
import {
  at,
  call,
  days,
  envWithout,
  expectBlocked,
  expectRefused,
  expectUnauthenticated,
  localEnv,
  login,
  loginToken,
  type TestEnv,
} from './helpers/api.ts';
import { countLineUsers, newSub, seedCoach } from './helpers/seed.ts';

const nonLocal: [string, TestEnv][] = [
  ['APP_ENV=production', { ...localEnv, APP_ENV: 'production' }],
  ['APP_ENV=staging', { ...localEnv, APP_ENV: 'staging' }],
  ['缺少 APP_ENV', envWithout('APP_ENV')],
];

describe('開發登入', () => {
  test.each(['http://localhost', 'http://localhost:8788', 'http://127.0.0.1:8787'])(
    '開發登入在 %s 可用',
    async (origin) => {
      const coach = await seedCoach();
      const { status, body } = await login(coach.line.sub, { origin });
      expect(status).toBe(200);
      expect(body).toMatchObject({ sessionToken: expect.any(String), role: 'coach' });
    },
  );

  test.each(['https://demo.trycloudflare.com', 'https://localhost.example.com', 'http://192.168.1.10:8787'])(
    '開發登入在 %s 回 401，不寫入資料',
    async (origin) => {
      const sub = newSub();
      const response = await login(sub, { origin });
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
      expect(await countLineUsers(sub)).toBe(0);
    },
  );

  describe.each(nonLocal)('%s', (_, env) => {
    test.each(['dev', 'line'])('AUTH_MODE=%s 時拒絕 devUser，不寫入資料', async (AUTH_MODE) => {
      const sub = newSub();
      expectBlocked(await login(sub, { env: { ...env, AUTH_MODE } }));
      expect(await countLineUsers(sub)).toBe(0);
    });
  });

  test('本地但 AUTH_MODE=line 時拒絕 devUser，不寫入資料', async () => {
    const sub = newSub();
    expectRefused(await login(sub, { env: { ...localEnv, AUTH_MODE: 'line' } }));
    expect(await countLineUsers(sub)).toBe(0);
  });
});

describe('X-Dev-Now', () => {
  const tunnel: TestEnv = { ...localEnv, AUTH_MODE: 'line', VARS_PROFILE: 'tunnel' };

  /** 100 天前登入的 session：以真實時間看已過期，只有採用 X-Dev-Now 才會有效。 */
  async function expiredSession() {
    const past = new Date(Date.now() - days(100));
    return { past, token: await loginToken((await seedCoach()).line.sub, { now: past }) };
  }

  test('本地採用 X-Dev-Now，沒帶時用真實時間', async () => {
    const { past, token } = await expiredSession();
    expect((await call('/me', { token, now: past })).status).toBe(200);
    expectUnauthenticated(await call('/me', { token, now: null }));
  });

  test('VARS_PROFILE=tunnel 忽略 X-Dev-Now：過期的 session 仍是過期，有效的不受影響', async () => {
    const { past, token } = await expiredSession();
    expectUnauthenticated(await call('/me', { token, now: past, env: tunnel }));

    const valid = await loginToken((await seedCoach()).line.sub, { now: null });
    expect((await call('/me', { token: valid, now: at(days(3650)), env: tunnel })).status).toBe(200);
  });

  test.each(nonLocal)('%s 忽略 X-Dev-Now，不能讓過期的 session 復活', async (_, env) => {
    const { past, token } = await expiredSession();
    expectBlocked(await call('/me', { token, now: past, env: { ...env, AUTH_MODE: 'line' } }));
  });
});
