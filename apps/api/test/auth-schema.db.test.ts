/** 登入相關資料表的約束（03-data-model.md〈B5. 資料模型〉）。 */
import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { loginTicket } from './helpers/api.ts';
import { seedCoach, seedLineUser, seedStudent, sql } from './helpers/seed.ts';

const unique = { code: '23505' };

describe('唯一約束', () => {
  test('line_users.line_user_id 不能重複', async () => {
    const [user, other] = [await seedLineUser(), await seedLineUser()];
    await expect(
      sql('UPDATE line_users SET line_user_id = $2 WHERE id = $1', [other.id, user.sub]),
    ).rejects.toMatchObject(unique);
  });

  test('一個 LINE 帳號最多一筆教練', async () => {
    const coach = await seedCoach();
    await expect(seedCoach(coach.line)).rejects.toMatchObject(unique);
  });

  test('同一教練底下，一個 LINE 帳號只能綁一位學員；不同教練各綁一位可以', async () => {
    const [coachA, coachB] = [await seedCoach(), await seedCoach()];
    const student = await seedStudent(coachA.id);
    await expect(seedStudent(coachA.id, student.line)).rejects.toMatchObject(unique);
    await expect(seedStudent(coachB.id, student.line)).resolves.toBeDefined();
  });

  test('同一教練可以有多位未綁定的學員', async () => {
    const coach = await seedCoach();
    for (const { id } of [await seedStudent(coach.id), await seedStudent(coach.id)]) {
      await sql('UPDATE students SET line_user_ref = NULL, bound_at = NULL WHERE id = $1', [id]);
    }
    const unbound = await sql('SELECT id FROM students WHERE coach_id = $1 AND line_user_ref IS NULL', [coach.id]);
    expect(unbound).toHaveLength(2);
  });
});

describe('外鍵', () => {
  const missing = { code: '23503' };

  test('學員不能指向不存在的教練或 LINE 帳號', async () => {
    await expect(seedStudent(randomUUID())).rejects.toMatchObject(missing);
    const coach = await seedCoach();
    await expect(seedStudent(coach.id, { id: randomUUID(), sub: 'x' })).rejects.toMatchObject(missing);
  });

  test('刪除 LINE 資料時一併刪除它的 login ticket', async () => {
    const coach = await seedCoach();
    await loginTicket(coach.line.sub);
    await sql('DELETE FROM coaches WHERE id = $1', [coach.id]);
    await sql('DELETE FROM line_users WHERE id = $1', [coach.line.id]);
    expect(await sql('SELECT 1 FROM login_tickets WHERE line_user_ref = $1', [coach.line.id])).toEqual([]);
  });
});
