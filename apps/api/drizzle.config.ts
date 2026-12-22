import { defineConfig } from 'drizzle-kit';

// 只讀 DATABASE_URL（由 scripts/with-db.ts 設定）；`generate` 不需要連線
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
