/** 每個 worker 一個 test_<id> 資料庫；每個測試檔開始前清空。 */
import pg from 'pg';
import { beforeAll, inject } from 'vitest';
import { resetDb } from '../../scripts/lib/reset-db.ts';

const adminUrl = inject('adminDatabaseUrl');
const database = `test_${process.env.VITEST_POOL_ID}`;
const url = new URL(adminUrl);
url.pathname = `/${database}`;

/** 測試用這個連線字串。 */
export const testDatabaseUrl = url.toString();
process.env.DB_ENV = 'test';

beforeAll(async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (rowCount === 0) await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(database)} TEMPLATE coach_tpl`);
  } finally {
    await admin.end();
  }
  await resetDb(testDatabaseUrl, 'test');
});
