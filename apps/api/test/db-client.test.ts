import type { Context } from 'hono';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { withDb } from '../src/db/client.ts';
import type { AppContext } from '../src/types.ts';

const client = vi.hoisted(() => ({ connect: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({
  default: {
    Client: class {
      connect = client.connect;
      end = client.end;
    },
  },
}));

const waitUntil = vi.fn();
const context = {
  env: { HYPERDRIVE: { connectionString: 'postgres://coach:coach@localhost:5432/coach' } },
  executionCtx: { waitUntil },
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
});
