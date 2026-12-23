/** `coach:approve`／`coach:revoke`（05-architecture.md〈B4〉〈教練核准〉、04-api-spec.md〈B6〉〈立即失效〉）。 */
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { testDatabaseUrl } from '../../../test/db/setup.ts';
import { call, login, loginToken } from './helpers/api.ts';
import { countSessions, newSub, seedCoach, seedStudent, sql } from './helpers/seed.ts';

const root = join(import.meta.dirname, '../../..');

function cli(...args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['--import', 'tsx', 'scripts/coach.ts', ...args],
      { cwd: root, env: { ...process.env, DATABASE_URL: testDatabaseUrl } },
      (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
    );
  });
}

test('核准後可用教練身分登入；重複核准不會重設教練的姓名', async () => {
  const sub = newSub();
  expect((await login(sub)).body.identities).toEqual([]);

  expect(await cli('approve', sub)).toMatchObject({ code: 0 });
  const { body } = await login(sub);
  expect(body.role).toBe('coach');

  await sql("UPDATE coaches SET name = '改過的名字' WHERE id = $1", [body.identity.coachId]);
  expect(await cli('approve', sub)).toMatchObject({ code: 0 });
  expect(await sql('SELECT name, status FROM coaches WHERE id = $1', [body.identity.coachId])).toEqual([
    { name: '改過的名字', status: 'approved' },
  ]);
});

test('取消資格：刪除教練身分的 session，其學員的不受影響；再核准時沿用同一筆教練', async () => {
  const coach = await seedCoach();
  const student = await seedStudent(coach.id);
  const coachToken = await loginToken(coach.line.sub);
  const studentToken = await loginToken(student.line.sub);

  expect(await cli('revoke', coach.line.sub)).toMatchObject({ code: 0 });
  expect(await countSessions(coach.line.sub)).toBe(0);
  expect((await call('/me', { token: studentToken })).status).toBe(200);
  expect((await login(coach.line.sub)).body.identities).toEqual([]);

  expect(await cli('approve', coach.line.sub)).toMatchObject({ code: 0 });
  expect((await login(coach.line.sub)).body.identity).toMatchObject({ coachId: coach.id });
  // 取消前的 session 不會跟著復活
  expect((await call('/me', { token: coachToken })).status).toBe(401);
});

test('取消資格只刪教練身分的 session，同一帳號的學員 session 保留', async () => {
  const coach = await seedCoach();
  const student = await seedStudent((await seedCoach()).id, coach.line);
  await sql("UPDATE line_users SET last_identity_type = 'student', last_identity_id = $2 WHERE id = $1", [
    coach.line.id,
    student.id,
  ]);
  const studentToken = await loginToken(coach.line.sub);

  expect(await cli('revoke', coach.line.sub)).toMatchObject({ code: 0 });
  expect((await call('/me', { token: studentToken })).status).toBe(200);
});

test('沒登入過的 LINE、不是教練的帳號、缺參數：失敗並說明原因', async () => {
  const unknown = await cli('approve', newSub());
  expect(unknown.code).toBe(1);
  expect(unknown.output).toContain('沒有登入過');

  const student = await seedStudent((await seedCoach()).id);
  const notCoach = await cli('revoke', student.line.sub);
  expect(notCoach.code).toBe(1);
  expect(notCoach.output).toContain('不是教練');

  const usage = await cli('approve');
  expect(usage.code).toBe(1);
  expect(usage.output).toContain('用法');
});
