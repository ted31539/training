import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { withDb } from '../db/client.ts';
import { authMode, isLocal } from '../env.ts';
import { errorBody } from '../errors.ts';
import type { AppContext } from '../types.ts';

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

/** 比對雜湊且走完全部位元組，回應時間不透露猜對多少。 */
async function tokenMatches(given: string | undefined, expected: string | undefined): Promise<boolean> {
  if (!given || !expected) return false;
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]!), 0) === 0;
}

export const healthz = new Hono<AppContext>().get('/', async (c) => {
  const body: { ok: true; db?: true; authMode?: string; varsProfile?: string } = { ok: true };
  if (isLocal(c.env)) {
    body.authMode = authMode(c.env);
    body.varsProfile = c.env.VARS_PROFILE;
  }
  // 查資料庫要帶 token（見 05-architecture.md〈B10〉），避免外部定期打讓 Neon 無法休眠
  if (c.req.query('db') === '1') {
    if (!(await tokenMatches(c.req.header('X-Health-Token'), c.env.HEALTH_TOKEN))) {
      return c.json(errorBody('UNAUTHENTICATED', '沒有權限'), 401);
    }
    await withDb(c, (db) => db.execute(sql`select 1`));
    body.db = true;
  }
  return c.json(body);
});
