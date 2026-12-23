/**
 * 種子資料，各階段在這裡加入（見 07-test-plan.md〈端對端測試（Playwright）〉）。
 * 全部是虛構資料；可重複執行，已存在的列會改回種子內容。
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { coaches, lineUsers, students } from '../../apps/api/src/db/schema.ts';
import { SEED_SUBS } from './constants.ts';

export async function seed(url: string, now: Date): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await drizzle(client).transaction(async (tx) => {
      const times = { createdAt: now, updatedAt: now };

      const lineUser = async (sub: string, displayName: string) => {
        const [row] = await tx
          .insert(lineUsers)
          .values({ lineUserId: sub, displayName, lastLoginAt: now, ...times })
          .onConflictDoUpdate({ target: lineUsers.lineUserId, set: { displayName, updatedAt: now } })
          .returning({ id: lineUsers.id });
        return row!.id;
      };
      const coach = async (lineUserRef: string, name: string) => {
        const values = { name, status: 'approved' as const };
        const [row] = await tx
          .insert(coaches)
          .values({ lineUserRef, ...values, ...times })
          .onConflictDoUpdate({ target: coaches.lineUserRef, set: { ...values, updatedAt: now } })
          .returning({ id: coaches.id });
        return row!.id;
      };
      // 學員的 id 固定，重複執行才認得出同一位
      const student = async (
        id: string,
        coachId: string,
        lineUserRef: string,
        name: string,
        status: 'active' | 'disabled',
      ) => {
        const values = { coachId, lineUserRef, name, status, boundAt: now };
        await tx
          .insert(students)
          .values({ id, ...values, ...times })
          .onConflictDoUpdate({ target: students.id, set: { ...values, updatedAt: now } });
      };

      const coachA = await coach(await lineUser(SEED_SUBS.coachA, '教練 A'), '教練 A');
      await coach(await lineUser(SEED_SUBS.coachB, '教練 B'), '教練 B');
      await lineUser(SEED_SUBS.unapproved, '未核准者');

      const dual = await lineUser(SEED_SUBS.coachAndStudent, '教練兼學員');
      await coach(dual, '教練兼學員');
      await student('00000000-0000-4000-8000-000000000001', coachA, dual, '教練兼學員', 'active');

      const bound = await lineUser(SEED_SUBS.boundStudent, '小明');
      await student('00000000-0000-4000-8000-000000000002', coachA, bound, '小明', 'active');
      const disabled = await lineUser(SEED_SUBS.disabledStudent, '已停用學員');
      await student('00000000-0000-4000-8000-000000000003', coachA, disabled, '已停用學員', 'disabled');
    });
  } finally {
    await client.end();
  }
}
