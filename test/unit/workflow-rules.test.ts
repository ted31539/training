import { describe, expect, test } from 'vitest';
import { checkWorkflow } from '../../scripts/lib/workflow-rules.ts';

const ok = `permissions: {}\njobs:\n  a:\n    steps:\n      - uses: actions/checkout@${'a'.repeat(40)} # v1\n`;

describe('checkWorkflow', () => {
  test('合規', () => {
    expect(checkWorkflow(ok)).toEqual([]);
  });
  test('pull_request_target', () => {
    expect(checkWorkflow(`on: pull_request_target\n${ok}`)).toHaveLength(1);
  });
  test('Action 用 tag', () => {
    expect(checkWorkflow(`${ok}      - uses: actions/setup-node@v4\n`)).toHaveLength(1);
  });
  test('缺頂層 permissions', () => {
    expect(checkWorkflow('jobs: {}\n')).toHaveLength(1);
  });
  test.each([
    ['write-all', '    permissions: write-all\n'],
    ['單一權限 write', '    permissions:\n      contents: write\n'],
    ['行內寫法', '    permissions: { contents: read, packages: write }\n'],
    ['引號', "    permissions:\n      id-token: 'write'\n"],
    ['後面接註解', '    permissions:\n      issues: write # why\n'],
  ])('job 層開寫入權限：%s', (_, permissions) => {
    expect(checkWorkflow(`${ok}  b:\n${permissions}`)).toHaveLength(1);
  });
  test('job 層唯讀權限與註解不擋', () => {
    expect(checkWorkflow(`${ok}  b:\n    permissions:\n      contents: read\n      # contents: write\n`)).toEqual([]);
  });
});
