/** 向 LINE 驗證 ID token 的網址、逾時與設定檢查（05-architecture.md〈B3〉〈環境〉、〈B4〉）。不連資料庫。 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { app } from '../src/app.ts';

const limiter = { limit: async () => ({ success: true }) };
const lineEnv = {
  APP_ENV: 'local',
  AUTH_MODE: 'line',
  TOKEN_MAC_KEY: 'test-only-mac-key-at-least-32-chars',
  LINE_LOGIN_CHANNEL_ID: '1234567890',
  LINE_API_BASE: 'http://fake-line.test',
  RATE_LIMIT_IP: limiter,
  RATE_LIMIT_AUTH_IP: limiter,
  RATE_LIMIT_SESSION: limiter,
  RATE_LIMIT_LINE_SUB: limiter,
};

const log = vi.fn();
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  log.mockReset();
  // afterEach 的 restoreAllMocks 會還原 console.log，所以每次重新攔截
  vi.spyOn(console, 'log').mockImplementation(log);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function loginWithLine(env: Record<string, unknown>) {
  const response = await app.request(
    'http://localhost/api/auth/line',
    { method: 'POST', body: JSON.stringify({ idToken: 'secret-id-token' }) },
    env as unknown as Env,
  );
  return { status: response.status, body: (await response.json()) as { error: { code: string } } };
}

async function expectInternal(env: Record<string, unknown>, logged: string) {
  const { status, body } = await loginWithLine(env);
  expect(status).toBe(500);
  expect(body.error.code).toBe('INTERNAL');
  const output = log.mock.calls.flat().join('\n');
  expect(output).toContain(logged);
  expect(output).not.toContain('secret-id-token');
}

describe('LINE_API_BASE 覆寫', () => {
  test.each([
    ['APP_ENV=production', { ...lineEnv, APP_ENV: 'production' }],
    ['APP_ENV=staging', { ...lineEnv, APP_ENV: 'staging' }],
    ['缺少 APP_ENV', { ...lineEnv, APP_ENV: undefined }],
  ])('%s 通過速率限制後，仍只向正式的 LINE 驗證', async (_, env) => {
    fetchMock.mockResolvedValue(Response.json({ error: 'invalid_request' }, { status: 400 }));
    const { status, body } = await loginWithLine(env);
    expect(status).toBe(401);
    expect(body.error.code).toBe('UNAUTHENTICATED');
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['https://api.line.me/oauth2/v2.1/verify']);
  });
});

describe('LINE 沒有回應', () => {
  test('超過 5 秒就中止，回 500 INTERNAL', async () => {
    // 換成已逾時的 signal，不用真的等
    const expired = AbortSignal.abort(new DOMException('timed out', 'TimeoutError'));
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(expired);
    fetchMock.mockImplementation(async (_, init) => {
      init?.signal?.throwIfAborted();
      return Response.json({ error: 'invalid_request' }, { status: 400 });
    });
    await expectInternal(lineEnv, 'TimeoutError');
    expect(timeout).toHaveBeenCalledWith(5000);
  });

  test('連線失敗回 500 INTERNAL，日誌看得出是 LINE', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expectInternal(lineEnv, 'LINE verify');
  });
});

describe('設定錯誤時拒絕，不向 LINE 送出請求', () => {
  test.each([
    ['空字串', { ...lineEnv, LINE_LOGIN_CHANNEL_ID: '' }],
    ['沒有設定', { ...lineEnv, LINE_LOGIN_CHANNEL_ID: undefined }],
  ])('LINE_LOGIN_CHANNEL_ID %s', async (_, env) => {
    await expectInternal(env, 'LINE_LOGIN_CHANNEL_ID');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
