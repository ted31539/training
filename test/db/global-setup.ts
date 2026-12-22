/** 啟動一個 Postgres（或用 TEST_DATABASE_URL），migrate 成範本庫 coach_tpl。絕不讀 DATABASE_URL。 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import { assertResettable } from '../../scripts/lib/db-safety.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    adminDatabaseUrl: string;
  }
}

const migrationsFolder = join(import.meta.dirname, '../../apps/api/drizzle');

function withDatabase(url: string, database: string): string {
  const next = new URL(url);
  next.pathname = `/${database}`;
  return next.toString();
}

export default async function setup(project: TestProject) {
  let adminUrl = process.env.TEST_DATABASE_URL;
  let stop = async () => {};

  if (!adminUrl) {
    const container = await new GenericContainer('postgres:17')
      .withEnvironment({ POSTGRES_USER: 'coach', POSTGRES_PASSWORD: 'coach', POSTGRES_DB: 'coach_test' })
      .withExposedPorts(5432)
      // 映像初始化時會重啟一次，所以等第二次 ready
      .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
      .start();
    stop = async () => {
      await container.stop();
    };
    adminUrl = `postgres://coach:coach@localhost:${container.getMappedPort(5432)}/coach_test`;
  }
  assertResettable('test', adminUrl);

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    // 清掉上次留下的資料庫（TEST_DATABASE_URL 指向的伺服器可能重複使用）
    const { rows } = await admin.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE datname = 'coach_tpl' OR datname ~ '^test_[0-9]+$'",
    );
    for (const { datname } of rows) await admin.query(`DROP DATABASE ${admin.escapeIdentifier(datname)} WITH (FORCE)`);
    await admin.query('CREATE DATABASE coach_tpl');
  } finally {
    await admin.end();
  }

  // 第一批資料表在階段 1；在那之前沒有 migration 檔
  if (existsSync(join(migrationsFolder, 'meta/_journal.json'))) {
    const client = new pg.Client({ connectionString: withDatabase(adminUrl, 'coach_tpl') });
    await client.connect();
    try {
      await migrate(drizzle(client), { migrationsFolder });
    } finally {
      await client.end();
    }
  }

  project.provide('adminDatabaseUrl', adminUrl);
  return stop;
}
