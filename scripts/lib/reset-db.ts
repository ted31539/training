import pg from 'pg';
import { assertResettable } from './db-safety.ts';

/** 清空 public schema 的所有資料表（migration 紀錄在 drizzle schema，不受影響）。 */
export async function resetDb(url: string, dbEnv = process.env.DB_ENV): Promise<void> {
  assertResettable(dbEnv, url);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
    );
    if (rows.length === 0) return;
    const tables = rows.map((r) => `public.${client.escapeIdentifier(r.tablename)}`).join(', ');
    await client.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  } finally {
    await client.end();
  }
}
