/**
 * 列出 <base>..HEAD 之間測試檔被刪除的 expect／test／it 行，與新增的 .skip／.only／.todo／.fixme。
 * 用法：pnpm check:tests [base SHA，預設 HEAD~1]。有任何一項就 exit 1，交給審查者判斷
 * （見 07-test-plan.md〈P2. 測試要求〉〈程式審查（全新 context）〉）。
 */
import { execFileSync } from 'node:child_process';
import { findTestWeakening } from './lib/test-diff.ts';

const base = process.argv[2] ?? 'HEAD~1';
if (base.startsWith('-')) {
  console.error(`base 不可以 - 開頭：${base}`);
  process.exit(2);
}

const diff = execFileSync(
  'git',
  ['diff', '--no-color', '--no-ext-diff', '-U0', `${base}..HEAD`, '--', '*.test.ts', '*.test.tsx', '*.spec.ts', '*.spec.tsx'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const found = findTestWeakening(diff);
if (found.length > 0) {
  console.error(`${base}..HEAD 有 ${found.length} 處測試被刪除或停用，請審查者逐條確認：`);
  console.error(found.join('\n'));
  process.exit(1);
}
console.log(`${base}..HEAD 沒有刪除或停用測試`);
