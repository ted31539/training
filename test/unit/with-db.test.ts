import { describe, expect, test } from 'vitest';
import { assertRemoteAllowed, assertTargetUrl, parseArgs, type GateDeps } from '../../scripts/lib/with-db-core.ts';

const deps = (over: { isTTY?: boolean; dirty?: string; origin?: string; answer?: string } = {}): GateDeps => ({
  isTTY: over.isTTY ?? true,
  ask: async () => over.answer ?? 'staging',
  git: (args) => {
    if (args[0] === 'status') return over.dirty ?? '';
    if (args[0] === 'rev-parse') return args[1] === 'HEAD' ? 'aaa\n' : `${over.origin ?? 'aaa'}\n`;
    return '';
  },
});

describe('parseArgs', () => {
  test('兩種 --env 寫法', () => {
    expect(parseArgs(['--env', 'local', '--', 'x', '-y'])).toEqual({ target: 'local', command: ['x', '-y'] });
    expect(parseArgs(['--env=e2e', '--', 'x'])).toEqual({ target: 'e2e', command: ['x'] });
  });
  test.each([[['--', 'x']], [['--env', 'prod', '--', 'x']], [['--env', 'local']], [['--env', 'local', '--']]])(
    '拒絕 %j',
    (argv) => {
      expect(() => parseArgs(argv)).toThrow();
    },
  );
});

describe('assertRemoteAllowed', () => {
  test('本機環境不檢查', async () => {
    await expect(assertRemoteAllowed('local', deps({ isTTY: false }))).resolves.toBeUndefined();
  });
  test('條件都符合才放行', async () => {
    await expect(assertRemoteAllowed('staging', deps())).resolves.toBeUndefined();
  });
  test.each([
    ['非互動終端機', { isTTY: false }],
    ['工作目錄不乾淨', { dirty: ' M a' }],
    ['HEAD 不等於 origin/main', { origin: 'bbb' }],
    ['確認名稱不符', { answer: 'y' }],
  ])('%s 時中止', async (_, over) => {
    await expect(assertRemoteAllowed('staging', deps(over))).rejects.toThrow();
  });
});

describe('assertTargetUrl', () => {
  const local = 'postgres://coach:coach@localhost:5432/coach';

  test.each(['local', 'e2e'] as const)('%s 接受本機', (target) => {
    expect(() => assertTargetUrl(target, local)).not.toThrow();
    expect(() => assertTargetUrl(target, 'postgres://coach:coach@127.0.0.1/coach')).not.toThrow();
  });
  test.each(['local', 'e2e'] as const)('%s 拒絕遠端主機', (target) => {
    expect(() => assertTargetUrl(target, 'postgres://u:p@db.example.com/coach')).toThrow('不是本機');
  });
  test.each(['local', 'e2e'] as const)('%s 拒絕帶 query 的連線字串', (target) => {
    expect(() => assertTargetUrl(target, `${local}?host=db.example.com`)).toThrow('query');
  });
  test('無法解析時的錯誤不帶連線字串', () => {
    let error: unknown;
    try {
      assertTargetUrl('local', 'postgres://u:topsecret@[bad/coach');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('topsecret');
  });
  test('遠端環境不套用本機檢查', () => {
    expect(() => assertTargetUrl('staging', 'postgres://u:p@db.example.com/coach?sslmode=require')).not.toThrow();
  });
});
