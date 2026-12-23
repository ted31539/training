/** 登入與取消資格／停用同時發生：不得留下之後會復活的 session（04-api-spec.md〈B6〉〈立即失效〉）。 */
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { testDatabaseUrl } from '../../../test/db/setup.ts';
import { call, login, loginTicket, select } from './helpers/api.ts';
import { countSessions, seedCoach, seedStudent, setCoachStatus, sql } from './helpers/seed.ts';

const root = join(import.meta.dirname, '../../..');
const revokeCli = (sub: string) =>
  promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/coach.ts', 'revoke', sub], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  });

/** 另一條連線，用來停在交易中間。 */
let other: pg.Client;
beforeEach(async () => {
  other = new pg.Client({ connectionString: testDatabaseUrl });
  await other.connect();
});
afterEach(() => other.end());

/** 等到有 count 條連線在等鎖，或 pending 已經結束（代表沒有被擋住）。 */
async function waitForBlocked(count: number, pending: Promise<unknown>) {
  let settled = false;
  void pending.finally(() => (settled = true)).catch(() => {});
  const blocked = () =>
    sql(
      `SELECT pid FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock' AND state = 'active'`,
    );
  await expect.poll(async () => settled || (await blocked()).length >= count, { timeout: 10_000 }).toBe(true);
}

test('取消資格進行中登入：等它完成後重新核對，不發教練 session', async () => {
  const coach = await seedCoach();
  await other.query('BEGIN');
  await other.query("UPDATE coaches SET status = 'revoked' WHERE id = $1", [coach.id]);

  const pending = login(coach.line.sub);
  await waitForBlocked(1, pending);
  await other.query('COMMIT');

  const { status, body } = await pending;
  expect(status).toBe(200);
  expect(body).toMatchObject({ identities: [] });
  expect(body).not.toHaveProperty('sessionToken');
  expect(await countSessions(coach.line.sub)).toBe(0);
});

test('停用學員進行中選身分：等它完成後重新核對，回 403', async () => {
  const student = await seedStudent((await seedCoach()).id);
  const ticket = await loginTicket(student.line.sub);
  await other.query('BEGIN');
  await other.query("UPDATE students SET status = 'disabled' WHERE id = $1", [student.id]);

  const pending = select(ticket, { type: 'student', studentId: student.id });
  await waitForBlocked(1, pending);
  await other.query('COMMIT');

  expect((await pending).status).toBe(403);
  expect(await countSessions(student.line.sub)).toBe(0);
});

test('登入進行中執行 coach:revoke：兩者都完成、不死結，重新核准後舊 session 不會復活', async () => {
  const coach = await seedCoach();
  // 讓登入停在寫入 auth_sessions 之前（已核對過身分）
  await other.query('BEGIN');
  await other.query('LOCK TABLE auth_sessions IN SHARE MODE');
  const pendingLogin = login(coach.line.sub);
  await waitForBlocked(1, pendingLogin);
  const pendingRevoke = revokeCli(coach.line.sub);
  await waitForBlocked(2, pendingRevoke);
  await other.query('COMMIT');

  const [{ status, body }] = await Promise.all([pendingLogin, pendingRevoke]);
  expect(status).toBe(200);
  expect(await countSessions(coach.line.sub)).toBe(0);
  await setCoachStatus(coach.id, 'approved');
  expect((await call('/me', { token: body.sessionToken })).status).toBe(401);
});
