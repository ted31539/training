/** 每次請求一筆日誌（05-architecture.md〈B10. 錯誤處理與日誌〉）。 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { app } from '../src/app.ts';
import { call, envWithout, envWithoutDb, localEnv, login, loginToken } from './helpers/api.ts';
import { newSub, seedCoach, seedStudent } from './helpers/seed.ts';

// 路由要在第一次請求前註冊
app.get('/coach/log-test/:id', (c) => c.json({ ok: true }));

const log = vi.fn();
beforeEach(() => {
  log.mockReset();
  vi.spyOn(console, 'log').mockImplementation(log);
});
afterEach(() => vi.restoreAllMocks());

/** 這次請求的日誌；同時確認只有一筆，而且是單行 JSON。 */
function onlyLog(): Record<string, unknown> {
  expect(log).toHaveBeenCalledOnce();
  const line = String(log.mock.calls[0]![0]);
  expect(line).not.toContain('\n');
  return JSON.parse(line);
}

test('已登入的請求記錄 requestId、路由樣式、狀態、耗時、角色與 coachId，不含網址裡的識別碼與 query', async () => {
  const { id: coachId, line } = await seedCoach();
  const token = await loginToken(line.sub);
  log.mockReset();

  await call('/coach/log-test/secret-id?name=secret-name', { token });
  const entry = onlyLog();
  expect(entry).toEqual({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    route: 'GET /api/coach/log-test/:id',
    status: 200,
    durationMs: expect.any(Number),
    role: 'coach',
    coachId,
  });
  expect(entry.durationMs).toBeGreaterThanOrEqual(0);
});

test('學員身分記錄 role 與所屬教練，不記錄 studentId、sub、token', async () => {
  const { id: coachId } = await seedCoach();
  const student = await seedStudent(coachId);
  const token = await loginToken(student.line.sub);
  log.mockReset();

  await call('/me', { token });
  expect(onlyLog()).toMatchObject({ route: 'GET /api/me', status: 200, role: 'student', coachId });
  const line = String(log.mock.calls[0]![0]);
  for (const secret of [student.id, student.line.sub, token]) expect(line).not.toContain(secret);
});

test('登入請求不記錄 sub、名稱與發出的 token', async () => {
  const { sub } = (await seedCoach()).line;
  const { body } = await login(sub);

  expect(onlyLog()).toMatchObject({ route: 'POST /api/auth/line', status: 200 });
  const line = String(log.mock.calls[0]![0]);
  for (const secret of [sub, '測試使用者', body.sessionToken]) expect(line).not.toContain(secret);
});

test('找不到的路徑只記錄前綴規則，不記錄實際網址', async () => {
  await call('/nope/secret-id');
  const entry = onlyLog();
  expect(entry.status).toBe(404);
  expect(JSON.stringify(entry)).not.toContain('secret-id');
});

test('401 也記錄一筆', async () => {
  await call('/me');
  expect(onlyLog()).toMatchObject({ route: 'GET /api/me', status: 401 });
});

test('403 記錄角色與 coachId', async () => {
  const { id: coachId } = await seedCoach();
  const token = await loginToken((await seedStudent(coachId)).line.sub);
  log.mockReset();
  await call('/coach/log-test/secret-id', { token });
  expect(onlyLog()).toMatchObject({ status: 403, role: 'student', coachId });
  expect(String(log.mock.calls[0]![0])).not.toContain('secret-id');
});

test('413 記錄一筆，不記錄內容', async () => {
  await call('/auth/line', { body: { idToken: 'secret-content'.repeat(20_000) } });
  expect(onlyLog()).toMatchObject({ route: 'POST /api/auth/line', status: 413 });
  expect(String(log.mock.calls[0]![0])).not.toContain('secret-content');
});

test('429 記錄一筆', async () => {
  await call('/me', { env: { ...localEnv, RATE_LIMIT_IP: { limit: async () => ({ success: false }) } } });
  expect(onlyLog()).toMatchObject({ route: 'GET /api/me', status: 429 });
});

test('未預期的錯誤只有一筆日誌：同一筆附上錯誤名稱與代碼，requestId 與回應相同', async () => {
  const { status, body } = await login(newSub(), { env: envWithoutDb });
  expect(status).toBe(500);
  const entry = onlyLog();
  expect(entry).toMatchObject({ route: 'POST /api/auth/line', status: 500, code: 'ECONNREFUSED' });
  expect(entry.error).toEqual(expect.any(String));
  expect(entry.requestId).toBe(body.error.details.requestId);
});

test('AUTH_MODE=dev 出現在非本地環境：只有一筆日誌，並寫明原因', async () => {
  const { status } = await call('/healthz', { env: envWithout('APP_ENV') });
  expect(status).toBe(500);
  const entry = onlyLog();
  expect(entry).toMatchObject({ status: 500 });
  expect(entry.message).toContain('AUTH_MODE=dev');
});
