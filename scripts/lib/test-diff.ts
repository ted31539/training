/**
 * 從 unified diff 找出可能弄鬆測試的改動（見 07-test-plan.md〈P2. 測試要求〉〈程式審查（全新 context）〉）。
 * 只提示，由審查者判斷；規格變更造成的修改是正當的。
 */
const testFile = /\.(test|spec)\.tsx?$/;
const removedPattern = /\bexpect\(|(?<![\w.$])(?:test|it)(?:\.\w+)*\(/;
const addedPattern = /\.(?:skip|skipIf|only|todo|fixme)\b/;

export function findTestWeakening(diff: string): string[] {
  const found: string[] = [];
  let oldPath = '';
  let path = '';
  let inHunk = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      oldPath = path = '';
      inHunk = false;
      continue;
    }
    if (line.startsWith('@@')) {
      inHunk = true;
      continue;
    }
    if (!inHunk && line.startsWith('--- ')) {
      oldPath = line.slice(4).replace(/^a\//, '');
      continue;
    }
    if (!inHunk && line.startsWith('+++ ')) {
      const newPath = line.slice(4);
      path = newPath === '/dev/null' ? oldPath : newPath.replace(/^b\//, '');
      continue;
    }
    if (!inHunk || !testFile.test(path)) continue;
    if (line.startsWith('-') && removedPattern.test(line)) {
      found.push(`${path}: 刪除 ${line.slice(1).trim()}`);
    } else if (line.startsWith('+') && addedPattern.test(line)) {
      found.push(`${path}: 新增 ${line.slice(1).trim()}`);
    }
  }
  return found;
}
