/** 資料庫錯誤的全域對應與交易重試（05-architecture.md〈B10. 錯誤處理與日誌〉）。 */
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { describe, expect, test, vi } from 'vitest';
import { transact } from '../src/db/client.ts';
import { fromDbError } from '../src/errors.ts';

/** Drizzle 會把 pg 的錯誤包在 cause。 */
const wrapped = (code: string) => new Error('Failed query', { cause: Object.assign(new Error('pg'), { code }) });

describe('fromDbError', () => {
  test.each([
    ['23505', 409, 'CONFLICT'],
    ['23503', 404, 'NOT_FOUND'],
    ['40P01', 409, 'CONFLICT'],
    ['40001', 409, 'CONFLICT'],
  ])('%s → %i %s', (pgCode, status, code) => {
    expect(fromDbError(wrapped(pgCode))).toMatchObject({ status, code });
    expect(fromDbError(Object.assign(new Error('pg'), { code: pgCode }))).toMatchObject({ status, code });
  });

  test('其他錯誤不轉換', () => {
    expect(fromDbError(wrapped('42P01'))).toBeUndefined();
    expect(fromDbError(new Error('x'))).toBeUndefined();
  });
});

describe('transact', () => {
  const run = async () => 'unused';
  const dbWith = (transaction: () => Promise<string>) => ({ transaction }) as unknown as NodePgDatabase;

  test.each(['40P01', '40001'])('%s 時整個交易重試一次', async (code) => {
    const transaction = vi.fn<() => Promise<string>>().mockRejectedValueOnce(wrapped(code)).mockResolvedValue('ok');
    await expect(transact(dbWith(transaction), run)).resolves.toBe('ok');
    expect(transaction).toHaveBeenCalledTimes(2);
  });

  test('重試後仍失敗就丟出，不再重試', async () => {
    const transaction = vi.fn<() => Promise<string>>().mockRejectedValue(wrapped('40P01'));
    await expect(transact(dbWith(transaction), run)).rejects.toThrow('Failed query');
    expect(transaction).toHaveBeenCalledTimes(2);
  });

  test('其他錯誤不重試', async () => {
    const transaction = vi.fn<() => Promise<string>>().mockRejectedValue(wrapped('23505'));
    await expect(transact(dbWith(transaction), run)).rejects.toThrow('Failed query');
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
