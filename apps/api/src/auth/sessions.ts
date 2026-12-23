/** session 的建立、查詢與延長（見 05-architecture.md〈B4〉〈Session〉〈每次請求檢查〉）。 */
import { and, eq, gt, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Transaction } from '../db/client.ts';
import { authSessions, coaches, lineUsers, students } from '../db/schema.ts';
import type { EnvVars } from '../env.ts';
import type { Auth } from '../types.ts';
import { identityId, toIdentity } from './identities.ts';
import { issueToken } from './token.ts';

const DAY = 24 * 60 * 60 * 1000;
/** 建立後最多 90 天，之後必須重新登入。 */
const MAX_AGE = 90 * DAY;
/** 距上次更新超過 1 天才延長，省一次寫入。 */
const RENEW_AFTER = DAY;

function expiresAt(env: EnvVars, now: Date, createdAt: Date): Date {
  const ttl = (Number(env.SESSION_TTL_DAYS) || 30) * DAY;
  return new Date(Math.min(now.getTime() + ttl, createdAt.getTime() + MAX_AGE));
}

/** 建立 session 並記住這次的身分。呼叫前必須在同一交易內確認過身分可用。 */
export async function createSession(
  tx: Transaction,
  env: EnvVars & { TOKEN_MAC_KEY?: string },
  { lineUserRef, auth, now }: { lineUserRef: string; auth: Auth; now: Date },
): Promise<string> {
  const { token, hash } = await issueToken(env.TOKEN_MAC_KEY, 'session');
  await tx.insert(authSessions).values({
    tokenHash: hash,
    lineUserRef,
    role: auth.role,
    coachId: auth.coachId,
    studentId: auth.role === 'student' ? auth.studentId : null,
    expiresAt: expiresAt(env, now, now),
    lastSeenAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await tx
    .update(lineUsers)
    .set({ lastIdentityType: auth.role, lastIdentityId: identityId(toIdentity(auth)), updatedAt: now })
    .where(eq(lineUsers.id, lineUserRef));
  return token;
}

/** 查有效的 session，並在同一句 SQL 重新核對身分；過期、撤銷或身分已失效都回 undefined。 */
export async function findSession(db: NodePgDatabase, env: EnvVars, tokenHash: string, now: Date) {
  const [row] = await db
    .select({
      id: authSessions.id,
      role: authSessions.role,
      coachId: authSessions.coachId,
      studentId: authSessions.studentId,
      createdAt: authSessions.createdAt,
      lastSeenAt: authSessions.lastSeenAt,
      lineUserId: lineUsers.lineUserId,
    })
    .from(authSessions)
    .innerJoin(lineUsers, eq(lineUsers.id, authSessions.lineUserRef))
    .innerJoin(coaches, eq(coaches.id, authSessions.coachId))
    .leftJoin(students, and(eq(students.coachId, authSessions.coachId), eq(students.id, authSessions.studentId)))
    .where(
      and(
        eq(authSessions.tokenHash, tokenHash),
        gt(authSessions.expiresAt, now),
        or(
          and(
            eq(authSessions.role, 'coach'),
            eq(coaches.status, 'approved'),
            eq(coaches.lineUserRef, authSessions.lineUserRef),
          ),
          // 教練被取消資格時，其學員仍可使用，所以這裡不看教練狀態
          and(
            eq(authSessions.role, 'student'),
            eq(students.status, 'active'),
            eq(students.lineUserRef, authSessions.lineUserRef),
          ),
        ),
      ),
    );
  if (!row) return undefined;

  if (now.getTime() - row.lastSeenAt.getTime() > RENEW_AFTER) {
    await db
      .update(authSessions)
      .set({ lastSeenAt: now, expiresAt: expiresAt(env, now, row.createdAt), updatedAt: now })
      .where(eq(authSessions.id, row.id));
  }
  const { role, coachId, studentId } = row;
  const auth: Auth = role === 'coach' ? { role, coachId } : { role, coachId, studentId: studentId! };
  return { auth, session: { id: row.id, lineUserId: row.lineUserId } };
}
