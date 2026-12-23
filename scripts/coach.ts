/**
 * 核准／取消教練資格（見 05-architecture.md〈B4〉〈教練核准〉）。
 * 本地用 `pnpm coach:approve <lineUserId>`、`pnpm coach:revoke <lineUserId>`；正式環境由使用者本人經 with-db 執行。
 */
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { authSessions, coaches, lineUsers } from '../apps/api/src/db/schema.ts';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [action, lineUserId, ...rest] = process.argv.slice(2);
if ((action !== 'approve' && action !== 'revoke') || !lineUserId || rest.length > 0) {
  fail('用法：pnpm coach:approve <lineUserId>／pnpm coach:revoke <lineUserId>');
}
const url = process.env.DATABASE_URL;
if (!url) fail('缺少 DATABASE_URL（請經 scripts/with-db.ts 執行）');

/** 成功回傳 undefined，否則回傳原因。 */
async function run(client: pg.Client, sub: string): Promise<string | undefined> {
  const db = drizzle(client);
  const now = new Date();
  const [user] = await db
    .select({ id: lineUsers.id, name: lineUsers.displayName })
    .from(lineUsers)
    .where(eq(lineUsers.lineUserId, sub));
  if (!user) return '這個 LINE 帳號沒有登入過；請對方先開啟 App，再從未核准畫面複製識別碼';

  if (action === 'approve') {
    // 已有教練資料時只改狀態，保留教練自己的姓名與設定
    await db
      .insert(coaches)
      .values({ lineUserRef: user.id, name: user.name, status: 'approved', createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: coaches.lineUserRef, set: { status: 'approved', updatedAt: now } });
    return undefined;
  }

  return db.transaction(async (tx) => {
    const [coach] = await tx
      .update(coaches)
      .set({ status: 'revoked', updatedAt: now })
      .where(eq(coaches.lineUserRef, user.id))
      .returning({ id: coaches.id });
    if (!coach) return '這個 LINE 帳號不是教練';
    // 只刪教練身分的 session，其學員的不動
    await tx.delete(authSessions).where(and(eq(authSessions.role, 'coach'), eq(authSessions.coachId, coach.id)));
    return undefined;
  });
}

const client = new pg.Client({ connectionString: url });
let problem: string | undefined;
try {
  await client.connect();
  problem = await run(client, lineUserId);
} finally {
  await client.end();
}
if (problem) fail(problem);
console.log(action === 'approve' ? '已核准教練' : '已取消教練資格，並登出該教練');
