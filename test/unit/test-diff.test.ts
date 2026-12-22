import { describe, expect, test } from 'vitest';
import { findTestWeakening } from '../../scripts/lib/test-diff.ts';

const header = (path: string) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n`;

describe('findTestWeakening', () => {
  test('只新增測試不列出', () => {
    const diff = `${header('test/unit/a.test.ts')}@@ -3,0 +4,3 @@\n+  test('新案例', () => {\n+    expect(1).toBe(1);\n+  });\n`;
    expect(findTestWeakening(diff)).toEqual([]);
  });

  test('刪除 expect、test、it 行都列出，並標出檔名', () => {
    const diff =
      `${header('packages/shared/rules/allocate.test.ts')}@@ -10,3 +9,0 @@\n` +
      `-  test('剩 4', () => {\n-    expect(shared.remaining).toBe(4);\n-  it('欠 1', () => {});\n`;
    const found = findTestWeakening(diff);
    expect(found).toHaveLength(3);
    expect(found.every((line) => line.startsWith('packages/shared/rules/allocate.test.ts:'))).toBe(true);
    expect(found[1]).toContain('expect(shared.remaining).toBe(4)');
  });

  test('放寬斷言（改寫 expect 行）會列出被刪的原斷言', () => {
    const diff =
      `${header('apps/api/test/plans.test.ts')}@@ -5 +5 @@\n` +
      `-    expect(body.remaining).toBe(4);\n+    expect(body.remaining).toBeGreaterThan(0);\n`;
    expect(findTestWeakening(diff)).toHaveLength(1);
  });

  test.each([
    ['test.skip', "+  test.skip('x', () => {});\n"],
    ['it.only', "+  it.only('x', () => {});\n"],
    ['describe.skip', "+describe.skip('x', () => {});\n"],
    ['test.todo', "+  test.todo('x');\n"],
    ['test.fixme', "+  test.fixme('x', async () => {});\n"],
    ['skipIf', "+  test.skipIf(true)('x', () => {});\n"],
  ])('新增 %s 會列出', (_, line) => {
    expect(findTestWeakening(`${header('e2e/login.spec.ts')}@@ -1,0 +2 @@\n${line}`)).toHaveLength(1);
  });

  test('刪除整個測試檔時以原檔名標示', () => {
    const diff =
      'diff --git a/e2e/old.spec.ts b/e2e/old.spec.ts\ndeleted file mode 100644\n--- a/e2e/old.spec.ts\n+++ /dev/null\n' +
      "@@ -1,2 +0,0 @@\n-test('a', async () => {\n-  expect(1).toBe(1);\n";
    const found = findTestWeakening(diff);
    expect(found).toHaveLength(2);
    expect(found[0]).toMatch(/^e2e\/old\.spec\.ts:/);
  });

  test('非測試檔、檔頭行、split( 之類的字不算', () => {
    const diff =
      `${header('scripts/lib/a.ts')}@@ -1 +1 @@\n-  expect(1);\n+  test.skip();\n` +
      `${header('test/unit/b.test.ts')}@@ -1 +1 @@\n-  const parts = s.split(',');\n+  const parts = s.split(';');\n`;
    expect(findTestWeakening(diff)).toEqual([]);
  });
});
