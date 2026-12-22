/** 本地啟動前補齊不 commit 的檔案；已存在的一律不動。 */
import { constants, copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

function copyIfMissing(from: string, to: string): void {
  if (existsSync(join(root, from)) && !existsSync(join(root, to))) {
    copyFileSync(join(root, from), join(root, to), constants.COPYFILE_EXCL);
    console.log(`已由 ${from} 建立 ${to}`);
  }
}

copyIfMissing('.env.example', '.env');
copyIfMissing('apps/api/.env.dev.example', 'apps/api/.env.dev');

// wrangler dev 需要 assets 目錄存在
const dist = join(root, 'apps/web/dist');
if (!existsSync(join(dist, 'index.html'))) {
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>placeholder</title>\n');
}
