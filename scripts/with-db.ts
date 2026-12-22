/**
 * 依 --env 挑一個連線字串設成 DATABASE_URL 再執行指令（見 05-architecture.md〈B3〉變數表）。
 * staging／production 只由使用者本人執行。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { askSecret } from './lib/ask-secret.ts';
import { readEnvFile } from './lib/env-file.ts';
import { assertRemoteAllowed, assertTargetUrl, parseArgs, type DbTarget } from './lib/with-db-core.ts';

const root = join(import.meta.dirname, '..');

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

async function databaseUrl(target: DbTarget): Promise<string | undefined> {
  switch (target) {
    case 'local':
    case 'e2e': {
      // CI 沒有 .env，改讀 process.env
      const vars = readEnvFile(join(root, '.env')) ?? process.env;
      return vars[target === 'local' ? 'DATABASE_URL' : 'DATABASE_URL_E2E'];
    }
    case 'staging':
      return readEnvFile(join(homedir(), '.config/coach/remote.env'))?.DATABASE_URL_DIRECT_STAGING;
    case 'production':
      // 正式連線字串不寫檔
      return askSecret('貼上 admin_cli 連線字串（不會顯示）：');
  }
}

const { target, command } = parseArgs(process.argv.slice(2));
await assertRemoteAllowed(target, {
  isTTY: Boolean(process.stdin.isTTY),
  ask,
  git: (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }),
});
const url = (await databaseUrl(target))?.trim();
if (!url) throw new Error(`with-db：找不到 ${target} 的連線字串`);
assertTargetUrl(target, url);

const [program, ...args] = command;
const result = spawnSync(program!, args, {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url, DB_ENV: target },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
