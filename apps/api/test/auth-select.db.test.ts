/** POST /auth/select：伺服器重新核對身分、login ticket（05-architecture.md〈B4. 登入與授權〉）。 */
import { describe, expect, test } from 'vitest';
import {
  at,
  call,
  envWithoutDb,
  expectRefused,
  forge,
  type Identity,
  login,
  loginTicket,
  minutes,
  select,
} from './helpers/api.ts';
import {
  countSessions,
  seedCoach,
  seedLineUser,
  seedStudent,
  setCoachStatus,
  setStudentStatus,
  sql,
} from './helpers/seed.ts';

/** 同時是教練與某教練學員的帳號。 */
async function seedDual() {
  const line = await seedLineUser();
  const coach = await seedCoach(line);
  const student = await seedStudent((await seedCoach()).id, line);
  return {
    line,
    coach: { type: 'coach', coachId: coach.id } satisfies Identity,
    student: { type: 'student', studentId: student.id } satisfies Identity,
  };
}

describe('選身分並記住', () => {
  test('C1-3 同時是教練與學員：選學員後，第二次直接進入學員身分；切換身分時一定回清單', async () => {
    const { line, coach, student } = await seedDual();

    const first = await login(line.sub);
    expect(first.status).toBe(200);
    expect(first.body).not.toHaveProperty('sessionToken');
    const chosen = await select(first.body.loginTicket, student);
    expect(chosen.status).toBe(200);
    expect(chosen.body).toMatchObject({ sessionToken: expect.any(String), role: 'student' });

    const again = await login(line.sub);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ sessionToken: expect.any(String), role: 'student', identity: student });

    const forced = await login(line.sub, { forceSelect: true });
    expect(forced.status).toBe(200);
    expect(forced.body).not.toHaveProperty('sessionToken');
    expect(forced.body.loginTicket).toEqual(expect.any(String));
    expect(forced.body.identities).toHaveLength(2);
    expect(forced.body.identities).toEqual(
      expect.arrayContaining([expect.objectContaining(coach), expect.objectContaining(student)]),
    );
    expect(forced.body.lastIdentity).toMatchObject(student);
  });

  test('切換到教練身分後，下次登入改為自動進入教練身分', async () => {
    const { line, coach, student } = await seedDual();
    expect((await select(await loginTicket(line.sub), student)).status).toBe(200);

    const switched = await select(await loginTicket(line.sub), coach);
    expect(switched.status).toBe(200);
    expect(switched.body.role).toBe('coach');
    expect((await login(line.sub)).body).toMatchObject({ role: 'coach', identity: coach });
  });
});

describe('不信任 client 送來的身分', () => {
  /** 選不可用的身分：403、不發 session，ticket 也視為已核銷（改選自己可用的身分也不行）。 */
  async function expectForbidden(sub: string, ticket: string, identity: Identity, own: Identity) {
    const response = await select(ticket, identity);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN_ROLE');
    expectRefused(await select(ticket, own));
    expect(await countSessions(sub)).toBe(0);
  }

  test('用自己的 ticket 選別人的教練身分回 403，ticket 不能再用', async () => {
    const { line, student } = await seedDual();
    const other = await seedCoach();
    await expectForbidden(line.sub, await loginTicket(line.sub), { type: 'coach', coachId: other.id }, student);
  });

  test('用自己的 ticket 選別人的學員身分回 403，ticket 不能再用', async () => {
    const { line, coach } = await seedDual();
    const other = await seedStudent((await seedCoach()).id);
    await expectForbidden(line.sub, await loginTicket(line.sub), { type: 'student', studentId: other.id }, coach);
  });

  test('取得 ticket 後學員被停用，選該身分回 403', async () => {
    const { line, coach, student } = await seedDual();
    const ticket = await loginTicket(line.sub);
    await setStudentStatus(student.studentId, 'disabled');
    await expectForbidden(line.sub, ticket, student, coach);
  });

  test('取得 ticket 後教練被取消資格，選該身分回 403', async () => {
    const { line, coach, student } = await seedDual();
    const ticket = await loginTicket(line.sub);
    await setCoachStatus(coach.coachId, 'revoked');
    await expectForbidden(line.sub, ticket, coach, student);
  });

  test('/auth/select 夾帶未列出的欄位回 400 VALIDATION_ERROR', async () => {
    const { line, coach } = await seedDual();
    const body = { loginTicket: await loginTicket(line.sub), identity: coach, role: 'coach' };
    const response = await call('/auth/select', { body });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('login ticket', () => {
  test('login ticket 用過一次後不能再用', async () => {
    const { line, coach, student } = await seedDual();
    const ticket = await loginTicket(line.sub);
    expect((await select(ticket, coach)).status).toBe(200);

    expectRefused(await select(ticket, coach));
    expectRefused(await select(ticket, student));
    expect(await countSessions(line.sub)).toBe(1);
  });

  test('同一張 login ticket 同時送出兩次，只有一次成功', async () => {
    const { line, coach } = await seedDual();
    const ticket = await loginTicket(line.sub);

    const results = await Promise.all([select(ticket, coach), select(ticket, coach)]);
    expect(results.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(await countSessions(line.sub)).toBe(1);
  });

  test('login ticket 2 分鐘內可用，超過就失效', async () => {
    const { line, coach } = await seedDual();
    const inTime = await loginTicket(line.sub);
    expect((await select(inTime, coach, { now: at(minutes(2) - 1000) })).status).toBe(200);

    const late = await loginTicket(line.sub);
    expectRefused(await select(late, coach, { now: at(minutes(2) + 1000) }));
    expect(await countSessions(line.sub)).toBe(1);
  });

  test('簽章不符的 login ticket 不查資料庫就回 401', async () => {
    const { line, coach } = await seedDual();
    const forged = forge(await loginTicket(line.sub));
    expect((await select(forged, coach, { env: envWithoutDb })).status).toBe(401);
  });

  test('資料庫只存 login ticket 的雜湊，找不到原文', async () => {
    const { line } = await seedDual();
    const ticket = await loginTicket(line.sub);
    const rows = await sql<{ row: string }>(
      'SELECT t::text AS row FROM login_tickets t JOIN line_users u ON u.id = t.line_user_ref WHERE u.line_user_id = $1',
      [line.sub],
    );
    expect(rows).toHaveLength(1);
    for (const part of [ticket, ...ticket.split('.')]) expect(rows[0]?.row).not.toContain(part);
  });
});
