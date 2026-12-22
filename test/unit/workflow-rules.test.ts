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
});
