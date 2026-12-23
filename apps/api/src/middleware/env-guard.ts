import { createMiddleware } from 'hono/factory';
import { isMisconfigured } from '../env.ts';
import { InternalError } from '../errors.ts';
import type { AppContext } from '../types.ts';

export const envGuard = createMiddleware<AppContext>(async (c, next) => {
  if (isMisconfigured(c.env)) throw new InternalError('AUTH_MODE=dev 只允許 APP_ENV=local');
  await next();
});
