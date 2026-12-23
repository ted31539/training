import { createMiddleware } from 'hono/factory';
import { routePath } from 'hono/route';
import { InternalError, pgErrorCode } from '../errors.ts';
import type { AppContext } from '../types.ts';

/**
 * 產生 requestId，並在請求結束時記一筆日誌（欄位見 05-architecture.md〈B10. 錯誤處理與日誌〉）。
 * 要排在最前面，才包含被其他 middleware 擋下的請求。
 */
export const requestLog = createMiddleware<AppContext>(async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  // 量耗時用實際時鐘，不用 c.var.now（測試會固定它）
  const start = performance.now();
  await next();

  const { status } = c.res;
  // 公開端點與被擋下的請求沒有 auth
  const auth: AppContext['Variables']['auth'] | undefined = c.var.auth;
  console.log(
    JSON.stringify({
      requestId,
      // 只記路由樣式：實際網址可能含識別碼與 query。找不到的路徑會是最後符合的前綴規則（例：/api/*）
      route: `${c.req.method} ${routePath(c, -1)}`,
      status,
      durationMs: Math.round(performance.now() - start),
      role: auth?.role,
      coachId: auth?.coachId,
      ...(c.error && status === 500 && describe(c.error)),
    }),
  );
});

/** 只記錄自己丟的訊息；其他錯誤的訊息可能含資料內容。 */
const describe = (error: Error) => ({
  error: error.name,
  code: pgErrorCode(error),
  message: error instanceof InternalError ? error.message : undefined,
});
