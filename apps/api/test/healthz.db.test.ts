import { expect, test } from 'vitest';
import { testDatabaseUrl } from '../../../test/db/setup.ts';
import { app } from '../src/app.ts';

test('?db=1 透過 HYPERDRIVE 連線字串查得到資料庫', async () => {
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException: () => {} };
  const env = { APP_ENV: 'local', HEALTH_TOKEN: 'test-token', HYPERDRIVE: { connectionString: testDatabaseUrl } };

  const response = await app.request(
    '/api/healthz?db=1',
    { headers: { 'X-Health-Token': 'test-token' } },
    env as unknown as Env,
    ctx as unknown as ExecutionContext,
  );

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ ok: true, db: true });
  await Promise.all(pending);
});
