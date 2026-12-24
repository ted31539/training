import { seed } from './seed/index.ts';

const dbEnv = process.env.DB_ENV;
const url = process.env.DATABASE_URL;
if (!dbEnv || !['local', 'e2e', 'test', 'staging'].includes(dbEnv)) {
  throw new Error(`拒絕 seed：DB_ENV=${dbEnv ?? '(未設定)'}`);
}
if (!url) throw new Error('缺少 DATABASE_URL（請經 scripts/with-db.ts 執行）');

const seedNow = process.env.SEED_NOW;
const now = !seedNow || seedNow === 'now' ? new Date() : new Date(seedNow);
if (Number.isNaN(now.getTime())) throw new Error(`SEED_NOW 格式錯誤：${seedNow}`);

await seed(url, now);
console.log('seed 完成');
