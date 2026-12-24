import { describe, expect, test } from 'vitest';
import { findMissing, hasTitle, parseAcceptance } from '../../scripts/lib/acceptance.ts';

// 用 Z 開頭的假代號，避免本檔被當成真正驗收列的測試
const doc = `# 測試計畫

| # | 代號 | Given | Then | 測試檔 | 階段 |
|---|---|---|---|---|---|
| Z1 | \`Z1-1\` | a | b | \`x.test.ts\` | 1 |
| Z1 | \`Z1-2\` | a | b | \`x.test.ts\` | 2（只驗 \`/me\`）、7（全部） |
| Z2 | \`Z2-1\` | a | b | \`x.test.ts\` | 4（身體數據項目在 7） |

| 流程 | 階段 |
|---|---|
| 登入 | 1 |

| 代號 | 範例 | 測試檔 | 階段 |
|---|---|---|---|
| \`ZA-1\` | 隔離 | \`t.test.ts\` | 1 起 |
`;

describe('parseAcceptance', () => {
  test('只讀有「代號」欄的表，階段取第一個數字', () => {
    const { items, problems } = parseAcceptance(doc);
    expect(problems).toEqual([]);
    expect(items).toEqual([
      { code: 'Z1-1', stage: 1 },
      { code: 'Z1-2', stage: 2 },
      { code: 'Z2-1', stage: 4 },
      { code: 'ZA-1', stage: 1 },
    ]);
  });

  test('代號空白、格式錯誤、重複、沒有階段都列為問題', () => {
    const bad = `| 代號 | 階段 |\n|---|---|\n|  | 1 |\n| Z1 | 1 |\n| \`Z3-1\` | 1 |\n| \`Z3-1\` | 2 |\n| \`Z4-1\` | — |\n`;
    expect(parseAcceptance(bad).problems).toHaveLength(4);
  });

  test('文件裡沒有任何代號表也算問題', () => {
    expect(parseAcceptance('| 流程 | 階段 |\n|---|---|\n| 登入 | 1 |\n').problems).toHaveLength(1);
  });
});

describe('hasTitle', () => {
  test.each([
    ["test('Z1-1 已核准教練登入', () => {})", true],
    ['it("Z1-1 x", () => {})', true],
    ['describe(`Z1-1 x`, () => {})', true],
    ["test.each([[1]])('Z1-1 %s', () => {})", true],
    ["test('登入 Z1-1', () => {})", false],
    ["test('Z1-10 x', () => {})", false],
    ["test.skip('Z1-1 x', () => {})", false],
    ["test.todo('Z1-1 x')", false],
    ["test.fixme('Z1-1 x', async () => {})", false],
    ['// Z1-1 只在註解', false],
  ])('%s → %s', (source, expected) => {
    expect(hasTitle(source, 'Z1-1')).toBe(expected);
  });
});

describe('findMissing', () => {
  const items = [
    { code: 'Z1-1', stage: 1 },
    { code: 'Z1-2', stage: 2 },
    { code: 'Z2-1', stage: 4 },
  ];
  test('只檢查階段 ≤ N 的條目', () => {
    expect(findMissing(items, 1, [])).toEqual([{ code: 'Z1-1', stage: 1 }]);
    expect(findMissing(items, 0, [])).toEqual([]);
  });
  test('任一測試檔有代號開頭的標題就算有', () => {
    const sources = ["test('Z1-1 a', () => {})", "test('Z1-2 b', () => {})"];
    expect(findMissing(items, 4, sources)).toEqual([{ code: 'Z2-1', stage: 4 }]);
  });
});
