/** 取得已驗證的 LINE 使用者：正式以 LINE 驗證 ID token，本地可用開發登入（見 05-architecture.md〈B4〉）。 */
import { authLineSchema } from '@coach/shared';
import type { Context } from 'hono';
import { z } from 'zod';
import { allowsDevOverrides, isDevAuthAllowed } from '../env.ts';
import { AppError, InternalError } from '../errors.ts';
import { parse } from '../request.ts';
import type { AppContext } from '../types.ts';

export interface LineProfile {
  sub: string;
  name: string;
  picture?: string;
}

/** 開發登入的格式只放後端，不進前端打包。 */
const devLoginSchema = authLineSchema.omit({ idToken: true }).extend({
  devUser: z.strictObject({
    sub: z.string().min(1).max(100),
    name: z.string().min(1).max(50),
    // 測試用大頭貼是相對路徑，所以不要求是網址
    picture: z.string().max(2048).optional(),
  }),
});

const lineResponseSchema = z.object({
  sub: z.string().min(1),
  name: z.string().default(''),
  picture: z.string().optional(),
});

/** LINE 沒有回應時，不讓登入一直卡住。 */
const VERIFY_TIMEOUT_MS = 5000;

const loginFailed = () => new AppError('UNAUTHENTICATED', '登入失敗，請重新開啟');

async function verifyIdToken(c: Context<AppContext>, idToken: string): Promise<LineProfile> {
  const base = (allowsDevOverrides(c.env) && c.env.LINE_API_BASE) || 'https://api.line.me';
  const clientId = c.env.LINE_LOGIN_CHANNEL_ID;
  if (!clientId) throw new InternalError('缺少 LINE_LOGIN_CHANNEL_ID');
  const response = await fetch(`${base}/oauth2/v2.1/verify`, {
    method: 'POST',
    body: new URLSearchParams({ id_token: idToken, client_id: clientId }),
    signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
  }).catch((error: Error) => {
    throw new InternalError(`LINE verify 連線失敗：${error.name}`);
  });
  // LINE 以 400 表示 token 無效；其他狀態是 LINE 或設定的問題，重新登入也沒有用
  if (response.status === 400) throw loginFailed();
  if (!response.ok) throw new InternalError(`LINE verify 回應 ${response.status}`);
  return lineResponseSchema.parse(await response.json());
}

export async function resolveLogin(
  c: Context<AppContext>,
  body: unknown,
): Promise<{ profile: LineProfile; forceSelect: boolean }> {
  if (typeof body === 'object' && body !== null && 'devUser' in body) {
    if (!isDevAuthAllowed(c.env, c.req.url)) throw loginFailed();
    const { devUser, forceSelect = false } = parse(devLoginSchema, body);
    return { profile: devUser, forceSelect };
  }
  const { idToken, forceSelect = false } = parse(authLineSchema, body);
  return { profile: await verifyIdToken(c, idToken), forceSelect };
}
