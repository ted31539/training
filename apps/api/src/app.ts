/** 只放 Hono app，測試引入這個檔；部署入口是 index.ts。 */
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AppError, errorBody, fromDbError, InternalError, pgErrorCode } from './errors.ts';
import { requireRole, requireSession } from './middleware/auth.ts';
import { buildId } from './middleware/build-id.ts';
import { envGuard } from './middleware/env-guard.ts';
import { now } from './middleware/now.ts';
import { limitByIp } from './middleware/rate-limit.ts';
import { securityHeaders } from './middleware/security-headers.ts';
import { auth } from './routes/auth.ts';
import { healthz } from './routes/healthz.ts';
import { me } from './routes/me.ts';
import type { AppContext } from './types.ts';

export const app = new Hono<AppContext>().basePath('/api');

// 順序有意義：便宜的檢查在前，資料庫最後（requireSession 驗過簽章才連線）
app.use(async (c, next) => {
  c.set('requestId', crypto.randomUUID());
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
});
app.use(buildId);
app.use(securityHeaders);
app.use(envGuard);
app.use(now);
app.use(limitByIp('RATE_LIMIT_IP'));
app.use('/auth/*', limitByIp('RATE_LIMIT_AUTH_IP'));
app.use('/google/*', limitByIp('RATE_LIMIT_AUTH_IP'));
app.use(
  bodyLimit({
    maxSize: 256 * 1024,
    onError: () => {
      throw new AppError('PAYLOAD_TOO_LARGE', '內容太大，無法送出');
    },
  }),
);
app.use(requireSession((route) => globalMiddleware.has(route)));
// 到這裡為止都是共用 middleware；之後註冊的一律視為需要 session 的路由
const globalMiddleware = new Set(app.routes);
app.use('/coach/*', requireRole('coach'));
app.use('/student/*', requireRole('student'));

app.route('/healthz', healthz);
app.route('/auth', auth);
app.route('/me', me);

app.notFound((c) => c.json(errorBody('NOT_FOUND', '找不到資料'), 404));
app.onError((error, c) => {
  const expected = error instanceof AppError ? error : fromDbError(error);
  if (expected) return c.json(errorBody(expected.code, expected.message, expected.details), expected.status);
  const { requestId } = c.var;
  // 只記錄自己丟的訊息；其他錯誤的訊息可能含資料內容
  const message = error instanceof InternalError ? error.message : undefined;
  console.log(JSON.stringify({ requestId, route: c.req.path, error: error.name, code: pgErrorCode(error), message }));
  return c.json(errorBody('INTERNAL', '發生錯誤', { requestId }), 500);
});
