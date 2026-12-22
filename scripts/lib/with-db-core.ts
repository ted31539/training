import { assertLocalUrl } from './db-safety.ts';

export const DB_TARGETS = ['local', 'e2e', 'staging', 'production'] as const;
export type DbTarget = (typeof DB_TARGETS)[number];

/** 解析 `--env <名稱>`／`--env=<名稱>` 與 `--` 之後的指令。 */
export function parseArgs(argv: string[]): { target: DbTarget; command: string[] } {
  const separator = argv.indexOf('--');
  if (separator === -1 || separator === argv.length - 1) {
    throw new Error('用法：with-db --env local|e2e|staging|production -- <指令>');
  }
  const options = argv.slice(0, separator);
  let value: string | undefined;
  if (options.length === 2 && options[0] === '--env') value = options[1];
  else if (options.length === 1 && options[0]?.startsWith('--env=')) value = options[0].slice('--env='.length);
  const target = DB_TARGETS.find((t) => t === value);
  if (!target) throw new Error(`with-db：--env 必須是 ${DB_TARGETS.join('／')}`);
  return { target, command: argv.slice(separator + 1) };
}

export interface GateDeps {
  isTTY: boolean;
  ask: (question: string) => Promise<string>;
  git: (args: string[]) => string;
}

/** 遠端環境的前置檢查：互動終端機、工作目錄乾淨、HEAD 等於 origin/main、輸入環境名稱確認。 */
export async function assertRemoteAllowed(target: DbTarget, deps: GateDeps): Promise<void> {
  if (target === 'local' || target === 'e2e') return;
  if (!deps.isTTY) throw new Error('遠端環境只能在互動終端機執行');
  if (deps.git(['status', '--porcelain']).trim() !== '') {
    throw new Error('工作目錄不乾淨，中止');
  }
  deps.git(['fetch', 'origin', 'main']);
  if (deps.git(['rev-parse', 'HEAD']).trim() !== deps.git(['rev-parse', 'origin/main']).trim()) {
    throw new Error('HEAD 與 origin/main 不同，中止（避免用未審查的程式拿遠端憑證）');
  }
  const answer = await deps.ask(`即將操作 ${target} 資料庫，輸入環境名稱確認：`);
  if (answer.trim() !== target) throw new Error('名稱不符，中止');
}

/** local／e2e 的連線字串只能指向本機。 */
export function assertTargetUrl(target: DbTarget, url: string): void {
  if (target === 'local' || target === 'e2e') assertLocalUrl(url, `with-db --env ${target}`);
}
