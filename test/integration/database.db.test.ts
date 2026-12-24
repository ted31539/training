import pg from 'pg';
import { expect, test } from 'vitest';
import { testDatabaseUrl } from '../db/setup.ts';

test('worker 專用的測試資料庫可連線，版本是 Postgres 17', async () => {
  const client = new pg.Client({ connectionString: testDatabaseUrl });
  await client.connect();
  try {
    const { rows } = await client.query<{ name: string; version: string }>(
      "SELECT current_database() AS name, current_setting('server_version_num') AS version",
    );
    expect(rows[0]?.name).toMatch(/^test_\d+$/);
    expect(rows[0]?.version).toMatch(/^17/);
  } finally {
    await client.end();
  }
});
