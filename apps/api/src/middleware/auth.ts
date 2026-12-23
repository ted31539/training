/** 預設拒絕與角色授權（見 05-architecture.md〈B4. 登入與授權〉）。 */
import type { Role } from '@coach/shared';
import { createMiddleware } from 'hono/factory';
import { matchedRoutes } from 'hono/route';
import type { RouterRoute } from 'hono/types';
import { findSession } from '../auth/sessions.ts';
import { verifyToken } from '../auth/token.ts';
import { withDb } from '../db/client.ts';
import { AppError } from '../errors.ts';
import type { AppContext } from '../types.ts';
import { enforceRateLimit } from './rate-limit.ts';

/** 不需要 session 的端點；要公開新端點必須加在這裡。含方法，避免同路徑的其他方法落到萬用路由時免登入。 */
const PUBLIC_ENDPOINTS = ['GET /api/healthz', 'HEAD /api/healthz', 'POST /api/auth/line', 'POST /api/auth/select'];

/**
 * 除了公開端點，凡是符合任何路由或前綴規則的請求都要 session；都不符合的由 notFound 回 404。
 * `isGlobal` 認得排在前面的共用 middleware。不能用路徑或方法判斷：`app.all('*')` 與 `app.use('*')` 兩者都相同。
 */
export const requireSession = (isGlobal: (route: RouterRoute) => boolean) =>
  createMiddleware<AppContext>(async (c, next) => {
    const registered = matchedRoutes(c).some((route) => !isGlobal(route));
    if (!registered || PUBLIC_ENDPOINTS.includes(`${c.req.method} ${c.req.path}`)) return next();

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
