/** 核心測試之外的登入規則：401 分法、記住的身分失效、封鎖名單（04-api-spec.md〈錯誤碼〉、05-architecture.md〈B4〉）。 */
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { app } from '../src/app.ts';
import {
  type ApiResult,
  at,
  call,
  days,
  envWithoutDb,
  forge,
  localEnv,
  login,
  loginTicket,
  loginToken,
  minutes,
  select,
} from './helpers/api.ts';
import {
  countLineUsers,
  countSessions,
  newSub,
  seedCoach,
  seedLineUser,
  seedStudent,
  setCoachStatus,
  setStudentStatus,
  sql,
} from './helpers/seed.ts';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function expect401({ status, body }: ApiResult, code: 'UNAUTHENTICATED' | 'SESSION_EXPIRED') {
  expect(status).toBe(401);
  expect(body.error.code).toBe(code);
}

/** 同時是教練與某教練學員的帳號。 */
async function seedDual() {
  const line = await seedLineUser();
  const coach = await seedCoach(line);
  const student = await seedStudent((await seedCoach()).id, line);
  return { line, coach, student };
}

describe('記住的身分失效', () => {
  test('記住的學員身分被停用、只剩教練身分：直接回教練 session，並改記教練身分', async () => {
    const { line, coach, student } = await seedDual();
    await select(await loginTicket(line.sub), { type: 'student', studentId: student.id });
    await setStudentStatus(student.id, 'disabled');

    const { status, body } = await login(line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      sessionToken: expect.any(String),
      role: 'coach',
      identity: { type: 'coach', coachId: coach.id },
    });
    expect(await sql('SELECT last_identity_type, last_identity_id FROM line_users WHERE id = $1', [line.id])).toEqual([
      { last_identity_type: 'coach', last_identity_id: coach.id },
    ]);
  });

  test('記住的教練身分被取消資格、只剩學員身分：直接回學員 session', async () => {
    const { line, coach, student } = await seedDual();
    await select(await loginTicket(line.sub), { type: 'coach', coachId: coach.id });
    await setCoachStatus(coach.id, 'revoked');

    const { status, body } = await login(line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      sessionToken: expect.any(String),
      role: 'student',
      identity: { type: 'student', studentId: student.id },
    });
  });

  test('教練身分被取消資格、學員身分被停用：回 blocked，不含 LINE 識別碼', async () => {
    const { line, coach, student } = await seedDual();
    await setCoachStatus(coach.id, 'revoked');
    await setStudentStatus(student.id, 'disabled');

    const { status, body } = await login(line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({ identities: [], blocked: 'student_disabled' });
    for (const key of ['sessionToken', 'loginTicket', 'lineUserId']) expect(body).not.toHaveProperty(key);
  });
});

describe('401 的分法', () => {
  test('沒帶 token、簽章不符回 UNAUTHENTICATED', async () => {
    const token = await loginToken((await seedCoach()).line.sub);
    expect401(await call('/me'), 'UNAUTHENTICATED');
    expect401(await call('/me', { token: forge(token) }), 'UNAUTHENTICATED');
  });

  test('login ticket 簽章不符、過期、用過回 UNAUTHENTICATED', async () => {
    const { line, coach } = await seedDual();
    const identity = { type: 'coach', coachId: coach.id } as const;
    const ticket = await loginTicket(line.sub);
    expect401(await select(forge(ticket), identity), 'UNAUTHENTICATED');
    expect401(await select(ticket, identity, { now: at(minutes(2)) }), 'UNAUTHENTICATED');
    expect((await select(ticket, identity)).status).toBe(200);
    expect401(await select(ticket, identity), 'UNAUTHENTICATED');
  });

  test('session 過期、登出回 SESSION_EXPIRED', async () => {
    const { line } = await seedCoach();
    const token = await loginToken(line.sub);
    expect401(await call('/me', { token, now: at(days(30)) }), 'SESSION_EXPIRED');
    await call('/auth/logout', { method: 'POST', token });
    expect401(await call('/me', { token }), 'SESSION_EXPIRED');
  });

  test('教練取消資格回 SESSION_EXPIRED', async () => {
    const coach = await seedCoach();
    const token = await loginToken(coach.line.sub);
    await setCoachStatus(coach.id, 'revoked');
    expect401(await call('/me', { token }), 'SESSION_EXPIRED');
  });

  test.each([
    ['停用', async (id: string) => setStudentStatus(id, 'disabled')],
    ['解除綁定', async (id: string) => sql('UPDATE students SET line_user_ref = NULL WHERE id = $1', [id])],
    [
      '改綁',
      async (id: string) =>
        sql('UPDATE students SET line_user_ref = $2 WHERE id = $1', [id, (await seedLineUser()).id]),
    ],
  ])('學員%s回 SESSION_EXPIRED', async (_, invalidate) => {
    const student = await seedStudent((await seedCoach()).id);
    const token = await loginToken(student.line.sub);
    await invalidate(student.id);
    expect401(await call('/me', { token }), 'SESSION_EXPIRED');
  });

  test('login ticket 不能當 session token 用，反之亦然，而且都不查資料庫', async () => {
    const { line } = await seedCoach();
    const ticket = await loginTicket(line.sub);
    const token = await loginToken(line.sub);
    expect401(await call('/me', { token: ticket, env: envWithoutDb }), 'UNAUTHENTICATED');
    const identity = { type: 'coach', coachId: '00000000-0000-4000-8000-000000000000' } as const;
    expect401(await select(token, identity, { env: envWithoutDb }), 'UNAUTHENTICATED');
  });
});

describe('/auth/logout', () => {
  test('成功回 204、沒有內容，只登出這一個 session', async () => {
    const { line } = await seedCoach();
    const [first, second] = [await loginToken(line.sub), await loginToken(line.sub)];

    const { status, text } = await call('/auth/logout', { method: 'POST', token: first });
    expect(status).toBe(204);
    expect(text).toBe('');
    expect(await countSessions(line.sub)).toBe(1);
    expect((await call('/me', { token: second })).status).toBe(200);
  });

  test('沒帶 token 回 401', async () => {
    expect401(await call('/auth/logout', { method: 'POST' }), 'UNAUTHENTICATED');
  });
});

describe('BLOCKED_LINE_SUBS', () => {
  test('命中時回 401 UNAUTHENTICATED，不查資料庫', async () => {
    const sub = newSub();
    const env = { ...envWithoutDb, BLOCKED_LINE_SUBS: `${sha256(newSub())}, ${sha256(sub)}` };
    expect401(await login(sub, { env }), 'UNAUTHENTICATED');
  });

  test('不在名單內的帳號照常登入', async () => {
    const coach = await seedCoach();
    const env = { ...localEnv, BLOCKED_LINE_SUBS: sha256(newSub()) };
    expect((await login(coach.line.sub, { env })).body.role).toBe('coach');
  });
});

describe('LINE 驗證結果', () => {
  const env = { ...localEnv, AUTH_MODE: 'line', LINE_API_BASE: 'http://line.test' };
  afterEach(() => void vi.unstubAllGlobals());

  test('LINE 說 ID token 無效：401 UNAUTHENTICATED', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'invalid_request' }, { status: 400 }));
    expect401(await call('/auth/line', { body: { idToken: 'x' }, env }), 'UNAUTHENTICATED');
  });

  test('LINE 服務故障不當成 token 無效：500 INTERNAL', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    const { status, body } = await call('/auth/line', { body: { idToken: 'x' }, env });
    expect(status).toBe(500);
    expect(body.error).toMatchObject({ code: 'INTERNAL', details: { requestId: expect.any(String) } });
  });
});

describe('/me 與請求格式', () => {
  test('/me 的內容：身分、lineSubHash（小寫 hex）、minClientBuild', async () => {
    const coach = await seedCoach();
    const student = await seedStudent(coach.id);

    expect((await call('/me', { token: await loginToken(coach.line.sub) })).body).toEqual({
      role: 'coach',
      identity: { type: 'coach', coachId: coach.id },
      lineSubHash: sha256(coach.line.sub),
      lineUserId: coach.line.sub,
      minClientBuild: null,
    });
    const env = { ...localEnv, MIN_CLIENT_BUILD: '20261223000000' };
    expect((await call('/me', { token: await loginToken(student.line.sub), env })).body).toEqual({
      role: 'student',
      identity: { type: 'student', studentId: student.id },
      lineSubHash: sha256(student.line.sub),
      minClientBuild: '20261223000000',
    });
  });

  test('不是 JSON 的內容回 400 VALIDATION_ERROR', async () => {
    const response = await app.request(
      'http://localhost/api/auth/line',
      { method: 'POST', body: '{' },
      localEnv as unknown as Env,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  test('同一個新帳號同時登入多次，只建立一筆 LINE 資料', async () => {
    const sub = newSub();
    const results = await Promise.all([login(sub), login(sub), login(sub)]);
    expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(await countLineUsers(sub)).toBe(1);
  });
});
