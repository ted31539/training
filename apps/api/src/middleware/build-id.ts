import { createMiddleware } from 'hono/factory';
import { BUILD_ID } from '../build-id.ts';
import type { AppContext } from '../types.ts';

export const buildId = createMiddleware<AppContext>(async (c, next) => {
  await next();
  // 放在 next() 之後：錯誤與 404 回應也會帶上
  c.res.headers.set('X-Build-Id', BUILD_ID);
});
