/** 只放 Hono app，測試引入這個檔；部署入口是 index.ts。 */
import { Hono } from 'hono';
import { errorBody } from './errors.ts';
import { buildId } from './middleware/build-id.ts';
import { envGuard } from './middleware/env-guard.ts';
import { now } from './middleware/now.ts';
import { healthz } from './routes/healthz.ts';
import type { AppContext } from './types.ts';

export const app = new Hono<AppContext>().basePath('/api');

app.use(async (c, next) => {
  c.set('requestId', crypto.randomUUID());
  await next();
});
app.use(buildId);
app.use(envGuard);
app.use(now);

app.route('/healthz', healthz);

app.notFound((c) => c.json(errorBody('NOT_FOUND', '找不到資料'), 404));
app.onError((error, c) => {
  // 不記錄訊息本文：可能含資料內容
  console.log(JSON.stringify({ requestId: c.var.requestId, error: error.name, route: c.req.path }));
  return c.json(errorBody('INTERNAL', '發生錯誤', { requestId: c.var.requestId }), 500);
});
