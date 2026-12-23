/** 以 app.request 直接呼叫 Hono app（見 05-architecture.md〈B1. 技術選型〉測試列）。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { expect } from 'vitest';
import { E2E_NOW } from '../../../../scripts/seed/constants.ts';
import { testDatabaseUrl } from '../../../../test/db/setup.ts';
import { app } from '../../src/app.ts';

export type TestEnv = Record<string, unknown>;

/** 與 e2e、CI 同一份 .env.e2e（APP_ENV=local、AUTH_MODE=dev）。 */
export const localEnv: TestEnv = {
  ...parseEnv(readFileSync(join(import.meta.dirname, '../../.env.e2e'), 'utf8')),
  HYPERDRIVE: { connectionString: testDatabaseUrl },
};

/** 拿掉指定的變數（例：沒有設定 APP_ENV）。 */
export const envWithout = (...keys: string[]): TestEnv =>
  Object.fromEntries(Object.entries(localEnv).filter(([key]) => !keys.includes(key)));

/** 連不上資料庫的環境：若請求先查資料庫會變成 500。 */
export const envWithoutDb: TestEnv = {
  ...localEnv,
  HYPERDRIVE: { connectionString: 'postgres://none:none@127.0.0.1:1/none' },
};

export const minutes = (n: number) => n * 60 * 1000;
export const days = (n: number) => n * 24 * 60 * minutes(1);
/** E2E_NOW 之後 ms 毫秒。 */
export const at = (ms: number) => new Date(Date.parse(E2E_NOW) + ms);

interface CallOptions {
  method?: string;
  body?: unknown;
  token?: string;
  /** X-Dev-Now；null 表示不帶 header。預設 E2E_NOW。 */
  now?: Date | null;
  env?: TestEnv;
  origin?: string;
}

export interface ApiResult {
  status: number;
  text: string;
  // 測試直接對回應內容下斷言，不預設型別
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

export async function call(path: string, options: CallOptions = {}): Promise<ApiResult> {
  const { body, token, now = at(0), env = localEnv, origin = 'http://localhost' } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token !== undefined) headers.Authorization = `Bearer ${token}`;
  if (now) headers['X-Dev-Now'] = now.toISOString();

  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException: () => {} };
  const response = await app.request(
    `${origin}/api${path}`,
    {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env as unknown as Env,
    ctx as unknown as ExecutionContext,
  );
  const text = await response.text();
  await Promise.all(pending);
  return { status: response.status, text, body: text === '' ? undefined : JSON.parse(text) };
}

type LoginOptions = Omit<CallOptions, 'body' | 'method' | 'token'> & { forceSelect?: boolean; picture?: string };

/** 開發登入（見 05-architecture.md〈B4. 登入與授權〉〈開發登入〉）。 */
export function login(sub: string, { forceSelect, picture, ...options }: LoginOptions = {}) {
  const devUser = { sub, name: '測試使用者', ...(picture && { picture }) };
  return call('/auth/line', { ...options, body: { devUser, ...(forceSelect && { forceSelect }) } });
}

/** 只有一個可用身分的帳號登入，取得 session token。 */
export async function loginToken(sub: string, options?: LoginOptions): Promise<string> {
  const { status, body } = await login(sub, options);
  expect(status).toBe(200);
  expect(body.sessionToken).toEqual(expect.any(String));
  return body.sessionToken;
}

/** 以 forceSelect 取得 login ticket。 */
export async function loginTicket(sub: string, options?: LoginOptions): Promise<string> {
  const { status, body } = await login(sub, { ...options, forceSelect: true });
  expect(status).toBe(200);
  expect(body.loginTicket).toEqual(expect.any(String));
  return body.loginTicket;
}

export type Identity = { type: 'coach'; coachId: string } | { type: 'student'; studentId: string };

export const select = (ticket: string, identity: Identity, options: Omit<CallOptions, 'body' | 'method'> = {}) =>
  call('/auth/select', { ...options, body: { loginTicket: ticket, identity } });

/** 改掉第一個字元，讓簽章不符。 */
export const forge = (token: string) => (token.startsWith('A') ? 'B' : 'A') + token.slice(1);

/** 401；文件沒有寫明何時用哪一個 401 錯誤碼，兩個都接受。 */
export function expectUnauthenticated({ status, body }: ApiResult) {
  expect(status).toBe(401);
  expect(['UNAUTHENTICATED', 'SESSION_EXPIRED']).toContain(body.error.code);
}

/** 登入被拒但文件沒有指定狀態碼：只要求是用戶端錯誤（404 代表端點不存在，不算）且沒有發 session。 */
export function expectRefused({ status, text, body }: ApiResult) {
  expect([400, 401, 403, 409]).toContain(status);
  expect(body.error.code).toEqual(expect.any(String));
  expect(text).not.toContain('sessionToken');
}

/** 非 local 環境：AUTH_MODE 防護與缺少速率限制 binding 都可能先擋下，狀態碼不只一種，只驗「被拒絕」。 */
export function expectBlocked({ status, text }: ApiResult) {
  expect(status).toBeGreaterThanOrEqual(400);
  expect(status).not.toBe(404);
  expect(text).not.toContain('sessionToken');
}
