import { describe, expect, test } from 'vitest';
import { app } from '../src/app.ts';
import { isDevAuthAllowed } from '../src/env.ts';
import { resolveNow } from '../src/middleware/now.ts';

const local = { APP_ENV: 'local', AUTH_MODE: 'dev', VARS_PROFILE: 'dev', HEALTH_TOKEN: 'test-token' };
const get = (path: string, env: Record<string, string>, headers?: Record<string, string>) =>
  app.request(path, { headers }, env as unknown as Env);

describe('/api/healthz', () => {
  test('local 回傳 authMode 與 varsProfile', async () => {
    const response = await get('/api/healthz', local);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, authMode: 'dev', varsProfile: 'dev' });
  });

  test.each(['staging', 'production', 'Local', ''])('APP_ENV=%j 只回 ok', async (APP_ENV) => {
    const response = await get('/api/healthz', { APP_ENV });
    expect(await response.json()).toEqual({ ok: true });
  });

  test('沒有 APP_ENV 這個 key 也只回 ok', async () => {
    const response = await get('/api/healthz', {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test('?db=1 的 token 不對回 401', async () => {
    const response = await get('/api/healthz?db=1', local, { 'X-Health-Token': 'wrong' });
    expect(response.status).toBe(401);
  });

  test.each<[string, Record<string, string>, Record<string, string> | undefined]>([
    ['token 不對', local, { 'X-Health-Token': 'wrong' }],
    ['沒帶 X-Health-Token', local, undefined],
    ['非 local 且沒設 HEALTH_TOKEN', { APP_ENV: 'production' }, { 'X-Health-Token': 'test-token' }],
  ])('?db=1 %s 回 401 UNAUTHENTICATED', async (_, env, headers) => {
    const response = await get('/api/healthz?db=1', env, headers);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });
});

describe('共同行為', () => {
  test.each(['/api/healthz', '/api/nope'])('%s 帶 X-Build-Id', async (path) => {
    expect((await get(path, local)).headers.get('X-Build-Id')).toBe('dev');
  });

  test('找不到的路徑回錯誤格式', async () => {
    const response = await get('/api/nope', local);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  test.each(['production', 'staging', undefined])('APP_ENV=%s 開著 AUTH_MODE=dev 一律拒絕', async (APP_ENV) => {
    const env = { AUTH_MODE: 'dev', ...(APP_ENV && { APP_ENV }) };
    const response = await get('/api/healthz', env);
    expect(response.status).toBe(500);
    expect(response.headers.get('X-Build-Id')).toBe('dev');
    expect(await response.json()).toMatchObject({ error: { code: 'INTERNAL' } });
  });
});

describe('isDevAuthAllowed', () => {
  test.each(['http://localhost:8787/api/x', 'http://127.0.0.1/api/x'])('允許 %s', (url) => {
    expect(isDevAuthAllowed(local, url)).toBe(true);
  });
  test('拒絕公開網址、非 local、line 模式', () => {
    expect(isDevAuthAllowed(local, 'https://a.trycloudflare.com/api/x')).toBe(false);
    expect(isDevAuthAllowed({ AUTH_MODE: 'dev' }, 'http://localhost/api/x')).toBe(false);
    expect(isDevAuthAllowed({ APP_ENV: 'local' }, 'http://localhost/api/x')).toBe(false);
  });
});

describe('X-Dev-Now', () => {
  const real = new Date('2030-01-01T00:00:00Z');
  const fake = '2026-12-15T02:00:00.000Z';

  test('local 採用', () => {
    expect(resolveNow(local, fake, real).toISOString()).toBe(fake);
  });
  test.each([
    ['production', { APP_ENV: 'production' }],
    ['staging', { APP_ENV: 'staging' }],
    ['缺少 APP_ENV', {}],
    ['tunnel', { APP_ENV: 'local', VARS_PROFILE: 'tunnel' }],
  ])('%s 忽略', (_, env) => {
    expect(resolveNow(env, fake, real)).toBe(real);
  });
  test('格式錯誤忽略', () => {
    expect(resolveNow(local, 'abc', real)).toBe(real);
  });
});
