import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { isLocal } from '../env.ts';
import { AppError, InternalError } from '../errors.ts';
import type { AppContext, RateLimiters } from '../types.ts';

/** 本地沒有 binding 就放行；其他環境缺少 binding 是設定錯誤，一律拒絕（見 05-architecture.md〈B3〉〈速率限制〉）。 */
export async function enforceRateLimit(c: Context<AppContext>, name: keyof RateLimiters, key: string): Promise<void> {
  const limiter = c.env[name];
  if (!limiter) {
    if (isLocal(c.env)) return;
    throw new InternalError(`缺少速率限制 binding ${name}`);
  }
  const { success } = await limiter.limit({ key });
  if (!success) throw new AppError('RATE_LIMITED', '操作太頻繁，請稍後再試');
}

/** Cloudflare 一定會帶這個 header，外部無法偽造；沒帶時共用同一個 key。 */
export const limitByIp = (name: 'RATE_LIMIT_IP' | 'RATE_LIMIT_AUTH_IP') =>
  createMiddleware<AppContext>(async (c, next) => {
    // healthz 沒有 binding 也要能回應，部署檢查才看得出 Worker 是否活著；查資料庫另有 token 保護
    if (c.env[name] || c.req.path !== '/api/healthz') {
      await enforceRateLimit(c, name, c.req.header('CF-Connecting-IP') ?? 'unknown');
    }
    await next();
  });
