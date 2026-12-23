import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Context } from 'hono';
import pg from 'pg';
import { isRetryable, pgErrorCode } from '../errors.ts';
import type { AppContext } from '../types.ts';

/**
 * 每個請求開一條連線（Workers 不可跨請求共用 I/O 物件，所以沒有全域 Pool），
 * 用完由 waitUntil 關閉，不拖慢回應。連線池由 Hyperdrive 負責。
 */
export async function withDb<T>(c: Context<AppContext>, run: (db: NodePgDatabase) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: c.env.HYPERDRIVE.connectionString });
  // 沒有監聽的 error 事件（例如閒置時斷線）會變成未捕捉的例外；訊息可能含資料內容，只記錯誤碼
  client.on('error', (error) => {
    console.log(JSON.stringify({ requestId: c.var.requestId, error: 'pg connection', code: pgErrorCode(error) }));
  });
  try {
    await client.connect();
    return await run(drizzle(client));
  } finally {
    c.executionCtx.waitUntil(client.end());
  }
}

export type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

/** 交易；遇到 deadlock 或 serialization failure 時整個重做一次。`run` 只能有資料庫操作，因為可能執行兩次。 */
export async function transact<T>(db: NodePgDatabase, run: (tx: Transaction) => Promise<T>): Promise<T> {
  try {
    return await db.transaction(run);
  } catch (error) {
    if (!isRetryable(error)) throw error;
    return await db.transaction(run);
  }
}
