import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export default async function globalSetup(): Promise<void> {
  // 確認不是誤接開發中的伺服器
  for (const port of [8788, 8789]) {
    const response = await fetch(`http://localhost:${port}/api/healthz`);
    const body = (await response.json()) as { varsProfile?: string };
    if (body.varsProfile !== 'e2e') {
      throw new Error(`:${port} 的 varsProfile 是 ${body.varsProfile}，不是 e2e`);
    }
  }
  const migrate = ['pnpm', '--filter', '@coach/api', 'exec', 'drizzle-kit', 'migrate'];
  execFileSync('node', ['--import', 'tsx', 'scripts/with-db.ts', '--env', 'e2e', '--', ...migrate], {
    cwd: join(import.meta.dirname, '..'),
    stdio: 'inherit',
  });
}
