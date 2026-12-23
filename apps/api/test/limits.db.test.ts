/** 速率限制、大小上限、安全 header（05-architecture.md〈B3〉〈速率限制〉〈安全 header〉、04-api-spec.md〈B7. API〉）。 */
import { describe, expect, test } from 'vitest';
import { app } from '../src/app.ts';
import {
  type ApiResult,
  at,
  call,
  days,
  envWithoutDb,
  forge,
  localEnv,
  login,
  loginToken,
  type TestEnv,
} from './helpers/api.ts';
import { newSub, seedCoach } from './helpers/seed.ts';

/** 假 limiter：前 allowed 次放行，並記下每次的 key。 */
function limiter(allowed: number) {
  const keys: string[] = [];
  return { keys, limit: async ({ key }: { key: string }) => ({ success: keys.push(key) <= allowed }) };
}

function expectRateLimited({ status, body }: ApiResult) {
  expect(status).toBe(429);
  expect(body.error.code).toBe('RATE_LIMITED');
}

const request = (path: string, init: RequestInit, env: TestEnv) =>
  app.request(`http://localhost/api${path}`, init, env as unknown as Env);

describe('速率限制', () => {
  test('所有 /api/* 以 IP 限制，超過回 429，不查資料庫', async () => {
    const RATE_LIMIT_IP = limiter(1);
    const env = { ...envWithoutDb, RATE_LIMIT_IP };
    const init = { headers: { 'CF-Connecting-IP': '203.0.113.7' } };
    expect((await request('/healthz', init, env)).status).toBe(200);
    expect((await request('/me', init, env)).status).toBe(429);
    expect(RATE_LIMIT_IP.keys).toEqual(['203.0.113.7', '203.0.113.7']);
  });

  test('/auth/* 另有較嚴的每 IP 限制，不影響其他路徑', async () => {
    const env = { ...envWithoutDb, RATE_LIMIT_AUTH_IP: limiter(0) };
    expectRateLimited(await login(newSub(), { env }));
    expectRateLimited(await call('/auth/logout', { method: 'POST', env }));
    expect((await call('/healthz', { env })).status).toBe(200);
  });

  test('每個 session 的限制在查資料庫前；簽章不符的 token 不計入', async () => {
    const token = await loginToken((await seedCoach()).line.sub);
    const RATE_LIMIT_SESSION = limiter(1);
    expect((await call('/me', { token: forge(token), env: { ...localEnv, RATE_LIMIT_SESSION } })).status).toBe(401);
    expect(RATE_LIMIT_SESSION.keys).toEqual([]);

    expect((await call('/me', { token, env: { ...localEnv, RATE_LIMIT_SESSION } })).status).toBe(200);
    expectRateLimited(await call('/me', { token, env: { ...envWithoutDb, RATE_LIMIT_SESSION } }));
    expect(new Set(RATE_LIMIT_SESSION.keys).size).toBe(1);
    expect(token).not.toContain(RATE_LIMIT_SESSION.keys[0]);
  });

  test('改寫 token 的編碼不能繞過每 session 限制', async () => {
    const token = await loginToken((await seedCoach()).line.sub);
    const RATE_LIMIT_SESSION = limiter(1);
    await call('/me', { token, env: { ...localEnv, RATE_LIMIT_SESSION } });
    // 寬鬆的 base64url 解碼會忽略結尾的 =，解出同一個簽章
    const { status } = await call('/me', { token: `${token}=`, env: { ...envWithoutDb, RATE_LIMIT_SESSION } });
    expect([401, 429]).toContain(status);
  });

  test('/auth/line 以 LINE sub 限制，在查資料庫前', async () => {
    const [sub, other] = [newSub(), newSub()];
    const RATE_LIMIT_LINE_SUB = limiter(2);
    const env = { ...localEnv, RATE_LIMIT_LINE_SUB };
    expect((await login(sub, { env })).status).toBe(200);
    expect((await login(other, { env })).status).toBe(200);
    expectRateLimited(await login(sub, { env: { ...envWithoutDb, RATE_LIMIT_LINE_SUB } }));
    const [first, second, third] = RATE_LIMIT_LINE_SUB.keys;
    expect(third).toBe(first);
    expect(second).not.toBe(first);
  });

  test.each(['production', 'staging', undefined])('APP_ENV=%s 沒有 binding 時一律拒絕', async (APP_ENV) => {
    const { status, body } = await call('/me', { env: { ...localEnv, AUTH_MODE: 'line', APP_ENV } });
    expect(status).toBe(500);
    expect(body.error.code).toBe('INTERNAL');
  });

  test('非 local 有 binding 時照常運作，且仍忽略 X-Dev-Now、拒絕 devUser', async () => {
    const token = await loginToken((await seedCoach()).line.sub, { now: null });
    const env = {
      ...localEnv,
      APP_ENV: 'production',
      AUTH_MODE: 'line',
      RATE_LIMIT_IP: limiter(10),
      RATE_LIMIT_AUTH_IP: limiter(10),
      RATE_LIMIT_SESSION: limiter(10),
      RATE_LIMIT_LINE_SUB: limiter(10),
    };
    expect((await call('/me', { token, env, now: at(days(3650)) })).status).toBe(200);
    const refused = await login(newSub(), { env });
    expect(refused.status).toBe(401);
    expect(refused.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('大小上限', () => {
  const post = (body: string) => request('/auth/line', { method: 'POST', body }, envWithoutDb);

  test('超過 256 KB 回 413 PAYLOAD_TOO_LARGE，剛好 256 KB 不擋', async () => {
    const tooLarge = await post('x'.repeat(256 * 1024 + 1));
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
    // 不是 JSON，所以是 400 而不是 413
    expect((await post('x'.repeat(256 * 1024))).status).toBe(400);
  });
});

describe('安全 header', () => {
  test.each([
    ['成功', '/healthz', 200],
    ['401', '/me', 401],
    ['404', '/nope', 404],
  ])('%s的回應都帶安全 header', async (_, path, status) => {
    const { headers, status: actual } = await request(path, {}, localEnv);
    expect(actual).toBe(status);
    expect(Object.fromEntries(headers)).toMatchObject({
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'strict-transport-security': 'max-age=31536000',
      'x-content-type-options': 'nosniff',
    });
    const csp = headers.get('Content-Security-Policy');
    for (const directive of ["default-src 'self'", "script-src 'self'", "frame-ancestors 'none'", "object-src 'none'"]) {
      expect(csp).toContain(directive);
    }
  });
});
