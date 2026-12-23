/** 一個 LINE 帳號目前可用的身分。登入前還沒有 coachId，所以這裡以 lineUserRef 查，不是多租戶 repository。 */
import type { Identity, IdentityOption } from '@coach/shared';
import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { coaches, students } from '../db/schema.ts';
import type { Auth } from '../types.ts';

export interface AvailableIdentity {
  auth: Auth;
  /** 回給前端的內容。 */
  option: IdentityOption;
}

/**
 * 已核准的教練、啟用中且綁定此 LINE 的學員。`/auth/line` 與 `/auth/select` 都以它為準，不信任 client。
 *
 * FOR SHARE：正在取消資格或停用時，等對方 commit 後以新狀態重新判斷；反過來，對方也要等這次登入 commit，
 * 才刪得到剛建立的 session。鎖的順序固定為 coaches → students → auth_sessions，與 coach:revoke 相同，不會死結。
 */
export async function listIdentities(tx: Transaction, lineUserRef: string): Promise<AvailableIdentity[]> {
  const coachRows = await tx
    .select({ coachId: coaches.id })
    .from(coaches)
    .where(and(eq(coaches.lineUserRef, lineUserRef), eq(coaches.status, 'approved')))
    .for('share');
  const studentRows = await tx
    .select({ studentId: students.id, coachId: students.coachId, coachName: coaches.name })
    .from(students)
    .innerJoin(coaches, eq(coaches.id, students.coachId))
    .where(and(eq(students.lineUserRef, lineUserRef), eq(students.status, 'active')))
    .orderBy(students.createdAt, students.id)
    .for('share', { of: students });
  return [
    ...coachRows.map(({ coachId }): AvailableIdentity => ({
      auth: { role: 'coach', coachId },
      option: { type: 'coach', coachId },
    })),
    ...studentRows.map(({ studentId, coachId, coachName }): AvailableIdentity => ({
      auth: { role: 'student', coachId, studentId },
      option: { type: 'student', studentId, coachName },
    })),
  ];
}

export async function hasDisabledStudent(tx: Transaction, lineUserRef: string): Promise<boolean> {
  const rows = await tx
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.lineUserRef, lineUserRef), eq(students.status, 'disabled')))
    .limit(1);
  return rows.length > 0;
}

export const toIdentity = (auth: Auth): Identity =>
  auth.role === 'coach' ? { type: 'coach', coachId: auth.coachId } : { type: 'student', studentId: auth.studentId };

/** 這個身分在 coaches 或 students 的 id。 */
export const identityId = (identity: Identity): string =>
  identity.type === 'coach' ? identity.coachId : identity.studentId;

export const findIdentity = (list: AvailableIdentity[], type: Identity['type'] | null, id: string | null) =>
  list.find(({ auth }) => auth.role === type && identityId(toIdentity(auth)) === id);
