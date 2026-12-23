/**
 * 登入授權測試的種子資料：依 03-data-model.md 的表名與欄位名直接寫入。
 * 每次呼叫都產生新的 id 與 LINE sub，測試之間不共用資料。
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll } from 'vitest';
import { E2E_NOW } from '../../../../scripts/seed/constants.ts';
import { testDatabaseUrl } from '../../../../test/db/setup.ts';

const pool = new pg.Pool({ connectionString: testDatabaseUrl });
afterAll(() => pool.end());

export async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  return (await pool.query<T>(text, params)).rows;
}

export const newSub = () => `U${randomUUID().replaceAll('-', '')}`;

export interface LineUser {
  id: string;
  sub: string;
}

export async function seedLineUser(): Promise<LineUser> {
  const user = { id: randomUUID(), sub: newSub() };
  await sql(
    `INSERT INTO line_users (id, line_user_id, display_name, last_login_at, created_at, updated_at)
     VALUES ($1, $2, '測試使用者', $3, $3, $3)`,
    [user.id, user.sub, E2E_NOW],
  );
  return user;
}

export async function seedCoach(user?: LineUser, status: 'approved' | 'revoked' = 'approved') {
  const line = user ?? (await seedLineUser());
  const id = randomUUID();
  const name = `教練-${id}`;
  await sql(
    `INSERT INTO coaches (id, line_user_ref, name, status, default_duration_min, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 60, $5, $5)`,
    [id, line.id, name, status, E2E_NOW],
  );
  return { id, name, line };
}

/** 已綁定 LINE 的學員；備註與可預約時間是可搜尋的特殊字串。 */
export async function seedStudent(coachId: string, user?: LineUser, status: 'active' | 'disabled' = 'active') {
  const line = user ?? (await seedLineUser());
  const id = randomUUID();
  const student = { id, line, name: `學員-${id}`, privateNote: `備註-${id}`, availableTimes: `可預約-${id}` };
  await sql(
    `INSERT INTO students
       (id, coach_id, name, private_note, available_times, status, line_user_ref, bound_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $8)`,
    [id, coachId, student.name, student.privateNote, student.availableTimes, status, line.id, E2E_NOW],
  );
  return student;
}

export const setCoachStatus = (id: string, status: 'approved' | 'revoked') =>
  sql('UPDATE coaches SET status = $2 WHERE id = $1', [id, status]);

export const setStudentStatus = (id: string, status: 'active' | 'disabled') =>
  sql('UPDATE students SET status = $2 WHERE id = $1', [id, status]);

/** 這個 LINE 帳號目前有幾筆 session。 */
export const countSessions = async (sub: string) =>
  (
    await sql(
      'SELECT s.id FROM auth_sessions s JOIN line_users u ON u.id = s.line_user_ref WHERE u.line_user_id = $1',
      [sub],
    )
  ).length;

export const countLineUsers = async (sub: string) =>
  (await sql('SELECT id FROM line_users WHERE line_user_id = $1', [sub])).length;
