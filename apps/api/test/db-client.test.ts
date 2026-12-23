import type { Context } from 'hono';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { withDb } from '../src/db/client.ts';
import type { AppContext } from '../src/types.ts';

const client = vi.hoisted(() => ({ connect: vi.fn(), end: vi.fn(), on: vi.fn() }));
vi.mock('pg', () => ({
  default: {
    Client: class {
      connect = client.connect;
      end = client.end;
      on = client.on;
    },
  },
}));

const waitUntil = vi.fn();
const context = {
  env: { HYPERDRIVE: { connectionString: 'postgres://coach:coach@localhost:5432/coach' } },
  executionCtx: { waitUntil },
  var: { requestId: 'request-1' },
} as unknown as Context<AppContext>;

describe('withDb', () => {
  const ended = Promise.resolve();

  beforeEach(() => {
    vi.resetAllMocks();
    client.end.mockReturnValue(ended);
  });

  test('成功時回傳結果並關閉連線', async () => {
    await expect(withDb(context, async () => 'result')).resolves.toBe('result');
    expect(client.end).toHaveBeenCalledOnce();
    expect(waitUntil).toHaveBeenCalledWith(ended);
  });

  test('連線失敗時丟出原錯誤、不執行查詢，仍關閉連線', async () => {
    client.connect.mockRejectedValue(new Error('connect failed'));
    const run = vi.fn();

    await expect(withDb(context, run)).rejects.toThrow('connect failed');
    expect(run).not.toHaveBeenCalled();
    expect(client.end).toHaveBeenCalledOnce();
    expect(waitUntil).toHaveBeenCalledWith(ended);
  });

  test('連線中途斷線時只記錄錯誤碼與 requestId，不記錄內容', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    client.connect.mockImplementation(() => {
      // 連線前就要監聽，沒有監聽的 error 事件會讓整個 Worker 中止
      expect(client.on).toHaveBeenCalledWith('error', expect.any(Function));
    });
    await withDb(context, async () => {
      const [, listener] = client.on.mock.calls[0]!;
      listener(Object.assign(new Error('學員小明的資料'), { code: '57P01' }));
    });

    expect(log).toHaveBeenCalledOnce();
    const output = String(log.mock.calls[0]![0]);
    expect(JSON.parse(output)).toMatchObject({ requestId: 'request-1', code: '57P01' });
    expect(output).not.toContain('小明');
    log.mockRestore();
  });
});
