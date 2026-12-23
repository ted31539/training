/** 預設拒絕也要涵蓋萬用路由：它們的 path 與全域 middleware 相同（05-architecture.md〈B4. 登入與授權〉）。 */
import type { Context } from 'hono';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const env = { APP_ENV: 'local', AUTH_MODE: 'dev', TOKEN_MAC_KEY: 'test-only-mac-key-at-least-32-chars' } as unknown as Env;

/** 路由要在第一次請求前註冊，所以每個測試各載入一份新的 app。 */
async function freshApp() {
  vi.resetModules();
  return (await import('../src/app.ts')).app;
}
type App = Awaited<ReturnType<typeof freshApp>>;

const handler = vi.fn(async (c: Context) => c.text('leak'));
beforeEach(() => void handler.mockClear());

describe('萬用路由沒有 session 一律 401', () => {
  test.each<[string, (app: App) => unknown, string, string]>([
    ["get('*')", (app) => app.get('*', handler), 'GET', '/api/anything'],
    ["get('/*')", (app) => app.get('/*', handler), 'GET', '/api/anything'],
    // basePath 是 /api，所以實際路徑是 /api/api/*
    ["get('/api/*')", (app) => app.get('/api/*', handler), 'GET', '/api/api/anything'],
    ["all('*')", (app) => app.all('*', handler), 'POST', '/api/anything'],
    ["on('PUT', '*')", (app) => app.on('PUT', '*', handler), 'PUT', '/api/anything'],
    ["use('*') 直接回應", (app) => app.use('*', handler), 'GET', '/api/anything'],
    // 公開的只有 GET /healthz、POST /auth/line、POST /auth/select，其他方法落到萬用路由時仍要 session
    ["all('*')，公開路徑的其他方法", (app) => app.all('*', handler), 'POST', '/api/healthz'],
    ["get('*')，公開路徑的其他方法", (app) => app.get('*', handler), 'GET', '/api/auth/line'],
  ])('%s', async (_, register, method, path) => {
    const app = await freshApp();
    register(app);
    const response = await app.request(`http://localhost${path}`, { method }, env);
    expect(response.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });
});

test('沒有註冊萬用路由時，未知路徑仍回 404，公開路徑不受影響', async () => {
  const app = await freshApp();
  const status = async (method: string, path: string) =>
    (await app.request(`http://localhost/api${path}`, { method }, env)).status;
  expect(await status('GET', '/nope')).toBe(404);
  expect(await status('GET', '/healthz')).toBe(200);
  expect(await status('HEAD', '/healthz')).toBe(200);
});
