import { resetDb } from './lib/reset-db.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('缺少 DATABASE_URL（請經 scripts/with-db.ts 執行）');
await resetDb(url);
console.log('資料庫已清空');
