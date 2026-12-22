/**
 * 列出 07-test-plan.md 中最早可執行階段 ≤ N、但測試檔找不到以代號開頭的標題的驗收條目。
 * 用法：pnpm check:acceptance <階段 N>。有缺就 exit 1（見 07〈各 Must 驗收條件〉）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findMissing, parseAcceptance } from './lib/acceptance.ts';

const arg = process.argv[2] ?? '';
if (!/^\d+$/.test(arg)) {
  console.error('用法：pnpm check:acceptance <階段 N>');
  process.exit(2);
}
const stage = Number(arg);
const root = join(import.meta.dirname, '..');

const { items, problems } = parseAcceptance(readFileSync(join(root, 'docs/07-test-plan.md'), 'utf8'));
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const skip = /(^|\/)(node_modules|dist|\.wrangler|\.pnpm-store)(\/|$)/;
const sources = ['apps', 'packages', 'test', 'e2e'].flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.(test|spec)\.tsx?$/.test(path) && !skip.test(path))
    .map((path) => readFileSync(join(root, dir, path), 'utf8')),
);

const missing = findMissing(items, stage, sources);
if (missing.length > 0) {
  console.error(`階段 ≤ ${stage} 有 ${missing.length} 條驗收條件找不到測試（測試標題要以代號開頭）：`);
  console.error(missing.map((item) => `${item.code}（階段 ${item.stage}）`).join('\n'));
  process.exit(1);
}
console.log(`階段 ≤ ${stage} 的 ${items.filter((item) => item.stage <= stage).length} 條驗收條件都有測試`);
