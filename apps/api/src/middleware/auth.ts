/** 預設拒絕與角色授權（見 05-architecture.md〈B4. 登入與授權〉）。 */
import type { Role } from '@coach/shared';
import { createMiddleware } from 'hono/factory';
import { matchedRoutes } from 'hono/route';
import { findSession } from '../auth/sessions.ts';
import { verifyToken } from '../auth/token.ts';
import { withDb } from '../db/client.ts';
import { AppError } from '../errors.ts';
import type { AppContext } from '../types.ts';
import { enforceRateLimit } from './rate-limit.ts';

/** 不需要 session 的路徑；要公開新路由必須加在這裡。 */
const PUBLIC_PATHS = ['/api/healthz', '/api/auth/line', '/api/auth/select'];

/**
 * 除了公開路徑，凡是有註冊路由或前綴規則的路徑都要 session。
 * 完全沒註冊的路徑不用 session，由 notFound 回 404。
 */
export const requireSession = createMiddleware<AppContext>(async (c, next) => {
  const registered = matchedRoutes(c).some(({ path }) => path !== '/api/*');
  if (!registered || PUBLIC_PATHS.includes(c.req.path)) return next();

  const [, token] = /^Bearer (\S+)$/i.exec(c.req.header('Authorization') ?? '') ?? [];
  const hash = token && (await verifyToken(c.env.TOKEN_MAC_KEY, 'session', token));
  if (!hash) throw new AppError('UNAUTHENTICATED', '請先登入');
  await enforceRateLimit(c, 'RATE_LIMIT_SESSION', hash);

  // 簽章通過才連資料庫，之後的路由共用同一條連線
  await withDb(c, async (db) => {
    const found = await findSession(db, c.env, hash, c.var.now);
    if (!found) throw new AppError('SESSION_EXPIRED', '登入已失效，請重新登入');
    c.set('db', db);
    c.set('auth', found.auth);
    c.set('session', found.session);
    await next();
  });
});

export const requireRole = (role: Role) =>
  createMiddleware<AppContext>(async (c, next) => {
    if (c.var.auth.role !== role) throw new AppError('FORBIDDEN_ROLE', '沒有權限使用這個功能');
    await next();
  });
