import { createMiddleware } from 'hono/factory';
import { isLocal, type EnvVars } from '../env.ts';
import type { AppContext } from '../types.ts';

/** `X-Dev-Now` 只在本地且不是 tunnel（公開網址）時採用；格式錯誤就忽略。 */
export function resolveNow(env: EnvVars, devNow: string | undefined, fallback = new Date()): Date {
  if (!devNow || !isLocal(env) || env.VARS_PROFILE === 'tunnel') return fallback;
  const parsed = new Date(devNow);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export const now = createMiddleware<AppContext>(async (c, next) => {
  c.set('now', resolveNow(c.env, c.req.header('X-Dev-Now')));
  await next();
});
