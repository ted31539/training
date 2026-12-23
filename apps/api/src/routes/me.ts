import type { MeResponse } from '@coach/shared';
import { Hono } from 'hono';
import { toIdentity } from '../auth/identities.ts';
import { sha256Hex } from '../auth/token.ts';
import type { AppContext } from '../types.ts';

export const me = new Hono<AppContext>().get('/', async (c) => {
  const { auth, session } = c.var;
  const response: MeResponse = {
    role: auth.role,
    identity: toIdentity(auth),
    lineSubHash: await sha256Hex(session.lineUserId),
    // 學員端不顯示 LINE 識別碼
    ...(auth.role === 'coach' && { lineUserId: session.lineUserId }),
    minClientBuild: c.env.MIN_CLIENT_BUILD || null,
  };
  return c.json(response);
});
