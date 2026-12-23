/** 測試後門不得進入正式打包（05-architecture.md〈B3〉〈測試後門的部署前檢查〉）。 */
import { join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { expect, test } from 'vitest';

async function bundle(mode: string): Promise<string> {
  const result = (await build({
    root: join(import.meta.dirname, '..'),
    mode,
    logLevel: 'silent',
    build: { write: false },
  })) as Rolldown.RolldownOutput;
  return result.output.map((file) => (file.type === 'chunk' ? file.code : '')).join('\n');
}

// e2e 模式一定要找得到，才證明標記不會被壓縮拿掉、下面的檢查有效
test('e2e 打包含有 __DEV_ONLY_MARKER__', { timeout: 60_000 }, async () => {
  expect(await bundle('e2e')).toContain('__DEV_ONLY_MARKER__');
});

test.each(['staging', 'production', 'tunnel'])('%s 打包沒有假 LIFF 與開發登入', { timeout: 60_000 }, async (mode) => {
  const code = await bundle(mode);
  expect(code).not.toContain('__DEV_ONLY_MARKER__');
  expect(code).not.toContain('devUser');
});
