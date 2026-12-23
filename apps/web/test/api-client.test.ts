/** API client（07-test-plan.md〈前端純邏輯單元測試（Vitest）〉、05-architecture.md〈B10〉）。 */
import type { Identity } from '@coach/shared';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ApiError, createApiClient, loginErrorMessage, type Session } from '../src/lib/api-client.ts';

const coach: Identity = { type: 'coach', coachId: 'coach-1' };
const student: Identity = { type: 'student', studentId: 'student-1' };

const ok = (body: unknown = { ok: true }, headers?: HeadersInit) => Response.json(body, { headers });
const failure = (status: number, code: string, details?: object) =>
  Response.json({ error: { code, message: `訊息 ${code}`, details } }, { status });
const expired = () => failure(401, 'SESSION_EXPIRED');

let session: Session | undefined;
const fetchMock = vi.fn<typeof fetch>();
let canRelogin = true;
const relogin = vi.fn<() => Promise<Session | undefined>>();
const onLoginFailed = vi.fn();
const onServerBuild = vi.fn();

const client = (sendDevNow = false) =>
  createApiClient({ fetch: fetchMock, currentSession: () => session, canRelogin: () => canRelogin, relogin, onLoginFailed, onServerBuild, sendDevNow });

const headersOf = (call: number) => new Headers(fetchMock.mock.calls[call]![1]?.headers);
const tokens = () => fetchMock.mock.calls.map((_, i) => headersOf(i).get('Authorization'));

beforeEach(() => {
  vi.resetAllMocks();
  canRelogin = true;
  session = { token: 'old', identity: coach };
  relogin.mockImplementation(async () => (session = { token: 'new', identity: coach }));
});
afterEach(() => vi.useRealTimers());

/** 依 token 回應：舊 token 一律 401。 */
const expireOldToken = () =>
  fetchMock.mockImplementation(async (_, init) =>
    new Headers(init?.headers).get('Authorization') === 'Bearer old' ? expired() : ok(),
  );

describe('送出請求', () => {
  test('相對路徑 /api、Bearer token、JSON 內容', async () => {
    fetchMock.mockResolvedValue(ok({ id: 1 }));
    expect(await client()('/coach/x', { method: 'POST', body: { a: 1 } })).toEqual({ id: 1 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/coach/x');
    expect(init).toMatchObject({ method: 'POST', body: '{"a":1}' });
    expect(headersOf(0).get('Authorization')).toBe('Bearer old');
    expect(headersOf(0).get('Content-Type')).toBe('application/json');
  });

  test('X-Dev-Now 只有本地才帶，值是當下時間', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T02:00:00Z') });
    fetchMock.mockImplementation(async () => ok());
    await client(true)('/me');
    await client(false)('/me');
    expect(headersOf(0).get('X-Dev-Now')).toBe('2026-12-15T02:00:00.000Z');
    expect(headersOf(1).has('X-Dev-Now')).toBe(false);
  });

  test('204 沒有內容', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await client()('/auth/logout', { method: 'POST' })).toBeUndefined();
  });

  test('指定 token 時不用目前的 session', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await client()('/auth/logout', { method: 'POST', token: 'previous' });
    expect(tokens()).toEqual(['Bearer previous']);
  });

  test('錯誤轉成 ApiError，保留狀態、錯誤碼、訊息與 details', async () => {
    fetchMock.mockResolvedValue(failure(422, 'RULE_VIOLATION', { rule: 'HAS_LOG' }));
    await expect(client()('/coach/x', { method: 'DELETE' })).rejects.toMatchObject({
      status: 422,
      code: 'RULE_VIOLATION',
      message: '訊息 RULE_VIOLATION',
      details: { rule: 'HAS_LOG' },
    });
  });

  test('錯誤回應不是 JSON 時仍是 ApiError', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 404 }));
    await expect(client()('/x')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('401 重新登入', () => {
  test('重新登入後以新 token 重送一次', async () => {
    expireOldToken();
    expect(await client()('/me')).toEqual({ ok: true });
    expect(relogin).toHaveBeenCalledTimes(1);
    expect(tokens()).toEqual(['Bearer old', 'Bearer new']);
    expect(onLoginFailed).not.toHaveBeenCalled();
  });

  test('同時多個 401 只重新登入一次，其他請求等結果後重送', async () => {
    expireOldToken();
    const request = client();
    await Promise.all([request('/a'), request('/b'), request('/c')]);
    expect(relogin).toHaveBeenCalledTimes(1);
    expect(tokens().filter((token) => token === 'Bearer new')).toHaveLength(3);
  });

  test('重新登入完成後才收到的舊 token 401，直接以新 token 重送，不再登入', async () => {
    let lateResponse!: (response: Response) => void;
    fetchMock.mockImplementation(async (url, init) => {
      if (new Headers(init?.headers).get('Authorization') !== 'Bearer old') return ok(url);
      return url === '/api/late' ? new Promise((resolve) => (lateResponse = resolve)) : expired();
    });
    const request = client();
    const late = request('/late');
    await request('/a');
    lateResponse(expired());
    expect(await late).toBe('/api/late');
    expect(relogin).toHaveBeenCalledTimes(1);
    expect(onLoginFailed).not.toHaveBeenCalled();
  });

  test.each(['/auth/line', '/auth/select', '/auth/logout'])('%s 的 401 不重新登入', async (path) => {
    fetchMock.mockImplementation(async () => failure(401, 'UNAUTHENTICATED'));
    await expect(client()(path, { method: 'POST' })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(relogin).not.toHaveBeenCalled();
    expect(onLoginFailed).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('每個 App 生命週期最多自動重新登入 1 次，第二次過期顯示錯誤頁', async () => {
    expireOldToken();
    const request = client();
    await request('/a');
    fetchMock.mockImplementation(async () => expired());
    await expect(request('/b')).rejects.toMatchObject({ status: 401 });
    expect(relogin).toHaveBeenCalledTimes(1);
    expect(onLoginFailed).toHaveBeenCalledTimes(1);
  });

  test('重送後仍是 401：不再重試，顯示錯誤頁', async () => {
    fetchMock.mockImplementation(async () => expired());
    await expect(client()('/a')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(relogin).toHaveBeenCalledTimes(1);
    expect(onLoginFailed).toHaveBeenCalledTimes(1);
  });

  test('重新登入沒有取得 session（例：要重新選身分）：不重送', async () => {
    fetchMock.mockImplementation(async () => expired());
    relogin.mockImplementation(async () => (session = undefined));
    await expect(client()('/a', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('重新登入變成另一個身分：原請求不以新身分重送', async () => {
    fetchMock.mockImplementation(async () => expired());
    relogin.mockImplementation(async () => (session = { token: 'new', identity: student }));
    await expect(client()('/coach/x', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('正在選身分時收到 401：不重新登入、不顯示錯誤頁，也不用掉唯一一次機會', async () => {
    expireOldToken();
    const request = client();
    canRelogin = false;
    await expect(request('/late')).rejects.toMatchObject({ status: 401 });
    expect(relogin).not.toHaveBeenCalled();
    expect(onLoginFailed).not.toHaveBeenCalled();

    canRelogin = true;
    expect(await request('/me')).toEqual({ ok: true });
    expect(relogin).toHaveBeenCalledTimes(1);
  });

  test('等待回應時已切換身分：舊身分的 401 不重送也不重新登入', async () => {
    fetchMock.mockImplementation(async () => {
      session = { token: 'switched', identity: student };
      return expired();
    });
    await expect(client()('/coach/x', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(relogin).not.toHaveBeenCalled();
  });
});

describe('5xx 重試', () => {
  const failOnce = () =>
    fetchMock.mockImplementationOnce(async () => failure(500, 'INTERNAL')).mockImplementation(async () => ok());

  test('GET 重試一次', async () => {
    failOnce();
    expect(await client()('/me')).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('GET 連續兩次 5xx 就放棄', async () => {
    fetchMock.mockImplementation(async () => failure(503, 'INTERNAL'));
    await expect(client()('/me')).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test.each(['POST', 'PATCH', 'PUT', 'DELETE'] as const)('%s 沒有標示冪等就不重試', async (method) => {
    failOnce();
    await expect(client()('/x', { method })).rejects.toMatchObject({ status: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('標示冪等的寫入重試一次', async () => {
    failOnce();
    await client()('/x', { method: 'POST', idempotent: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test.each([400, 404, 409, 429])('%i 不重試', async (status) => {
    fetchMock.mockImplementation(async () => failure(status, 'X'));
    await expect(client()('/me')).rejects.toMatchObject({ status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

test('每個回應（含錯誤）的 X-Build-Id 都交給版本檢查', async () => {
  fetchMock.mockResolvedValueOnce(ok({}, { 'X-Build-Id': 'build-1' }));
  await client()('/me');
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404, headers: { 'X-Build-Id': 'build-2' } }));
  await expect(client()('/x')).rejects.toThrow();
  expect(onServerBuild.mock.calls).toEqual([['build-1'], ['build-2']]);
});

test('loginErrorMessage：500 附代碼、401 與未知錯誤用固定文字、其他顯示伺服器訊息', () => {
  expect(loginErrorMessage(new ApiError(500, 'INTERNAL', '發生錯誤', { requestId: 'r-1' }))).toBe('發生錯誤（代碼 r-1）');
  expect(loginErrorMessage(new ApiError(429, 'RATE_LIMITED', '操作太頻繁，請稍後再試'))).toBe('操作太頻繁，請稍後再試');
  expect(loginErrorMessage(new ApiError(401, 'UNAUTHENTICATED', '登入失敗'))).toBe('無法登入，請稍後再開啟');
  expect(loginErrorMessage(new TypeError('Failed to fetch'))).toBe('無法登入，請稍後再開啟');
});
