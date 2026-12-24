/** 讀 07-test-plan.md 的驗收代號，檢查測試標題（見 07〈各 Must 驗收條件〉）。 */
export interface AcceptanceItem {
  code: string;
  stage: number;
}

const codeFormat = /^[A-Z][A-Z0-9]*-\d+$/;

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

/** 只讀表頭同時有「代號」「階段」的表；階段取欄內第一個數字（最早可執行階段）。 */
export function parseAcceptance(markdown: string): { items: AcceptanceItem[]; problems: string[] } {
  const items: AcceptanceItem[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  let columns: { code: number; stage: number } | undefined;
  let tables = 0;
  markdown.split('\n').forEach((line, index) => {
    if (!line.trimStart().startsWith('|')) {
      columns = undefined;
      return;
    }
    const row = cells(line);
    if (!columns) {
      const code = row.indexOf('代號');
      const stage = row.indexOf('階段');
      if (code >= 0 && stage >= 0) {
        columns = { code, stage };
        tables += 1;
      } else {
        columns = { code: -1, stage: -1 };
      }
      return;
    }
    if (columns.code < 0 || /^[-:\s|]+$/.test(line.trim())) return;
    const where = `07 第 ${index + 1} 行`;
    const code = (row[columns.code] ?? '').replaceAll('`', '').trim();
    const stage = /\d+/.exec(row[columns.stage] ?? '')?.[0];
    if (!codeFormat.test(code)) {
      problems.push(`${where}：代號格式錯誤「${code}」`);
    } else if (seen.has(code)) {
      problems.push(`${where}：代號重複 ${code}`);
    } else if (stage === undefined) {
      problems.push(`${where}：${code} 沒有階段`);
    } else {
      seen.add(code);
      items.push({ code, stage: Number(stage) });
    }
  });
  if (tables === 0) problems.push('07 找不到有「代號」與「階段」欄的表');
  return { items, problems };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 測試標題以代號開頭；.skip／.todo／.fixme 不算。 */
export function hasTitle(source: string, code: string): boolean {
  const title = new RegExp(
    `(?<![\\w.$])(?:test|it|describe)((?:\\.\\w+(?:\\([^)]*\\)+)?)*)\\(\\s*['"\`]${escape(code)}(?![\\w-])`,
    'g',
  );
  for (const match of source.matchAll(title)) {
    if (!/\.(?:skip|skipIf|todo|fixme)\b/.test(match[1] ?? '')) return true;
  }
  return false;
}

export function findMissing(items: AcceptanceItem[], stage: number, sources: string[]): AcceptanceItem[] {
  return items.filter((item) => item.stage <= stage && !sources.some((source) => hasTitle(source, item.code)));
}
