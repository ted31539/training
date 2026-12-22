import { createMiddleware } from 'hono/factory';
import { isMisconfigured } from '../env.ts';
import { errorBody } from '../errors.ts';
import type { AppContext } from '../types.ts';

export const envGuard = createMiddleware<AppContext>(async (c, next) => {
  if (isMisconfigured(c.env)) {
    console.log(JSON.stringify({ requestId: c.var.requestId, error: 'AUTH_MODE=dev outside local' }));
    return c.json(errorBody('INTERNAL', '發生錯誤', { requestId: c.var.requestId }), 500);
  }
  await next();
});
