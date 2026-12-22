/** 回傳違規清單。以文字比對，寧可誤擋。 */
export function checkWorkflow(source: string): string[] {
  const lines = source.split('\n').filter((line) => !line.trimStart().startsWith('#'));
  const problems: string[] = [];
  if (lines.some((line) => line.includes('pull_request_target'))) {
    problems.push('不得使用 pull_request_target');
  }
  if (lines.some((line) => line.includes('workflow_run'))) {
    problems.push('不得使用 workflow_run');
  }
  if (!lines.some((line) => /^permissions:\s*\{\}\s*$/.test(line))) {
    problems.push('頂層必須是 permissions: {}');
  }
  for (const line of lines) {
    const uses = /^\s*(?:-\s*)?uses:\s*(\S+)/.exec(line)?.[1];
    if (uses && !uses.startsWith('./') && !/@[0-9a-f]{40}$/.test(uses)) {
      problems.push(`Action 必須釘 commit SHA：${uses}`);
    }
  }
  return problems;
}
