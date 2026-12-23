/** Session 規則與每次請求檢查（05-architecture.md〈B4. 登入與授權〉）。時間一律以 X-Dev-Now 控制。 */
import { describe, expect, test } from 'vitest';
import {
  at,
  call,
  days,
  envWithoutDb,
  expectUnauthenticated,
  forge,
  localEnv,
  loginToken,
  minutes,
} from './helpers/api.ts';
import { seedCoach, seedLineUser, seedStudent, setCoachStatus, setStudentStatus, sql } from './helpers/seed.ts';

const me = (token: string, now = at(0)) => call('/me', { token, now });

async function readSession(sub: string) {
  const rows = await sql<{ last_seen_at: Date; expires_at: Date }>(
    `SELECT s.last_seen_at, s.expires_at FROM auth_sessions s
     JOIN line_users u ON u.id = s.line_user_ref WHERE u.line_user_id = $1`,
    [sub],
  );
  expect(rows).toHaveLength(1);
  return rows[0];
}

describe('session 期限', () => {
  test('session 登入後 30 天內有效，超過 30 天沒有使用就失效', async () => {
    const early = await loginToken((await seedCoach()).line.sub);
    expect((await me(early, at(days(30) - minutes(1)))).status).toBe(200);

    const late = await loginToken((await seedCoach()).line.sub);
    expectUnauthenticated(await me(late, at(days(30) + minutes(1))));
  });

  test('session 距上次更新 1 天內不更新，超過 1 天才把期限延到 30 天後', async () => {
    const { line } = await seedCoach();
    const token = await loginToken(line.sub);
    expect(await readSession(line.sub)).toEqual({ last_seen_at: at(0), expires_at: at(days(30)) });

    expect((await me(token, at(days(0.5)))).status).toBe(200);
    expect(await readSession(line.sub)).toEqual({ last_seen_at: at(0), expires_at: at(days(30)) });

    expect((await me(token, at(days(2)))).status).toBe(200);
    expect(await readSession(line.sub)).toEqual({ last_seen_at: at(days(2)), expires_at: at(days(32)) });
  });

  test('session 持續使用也不能超過建立後 90 天', async () => {
    const token = await loginToken((await seedCoach()).line.sub);
    for (const day of [25, 50, 75, 89]) expect((await me(token, at(days(day)))).status).toBe(200);
    expectUnauthenticated(await me(token, at(days(90) + minutes(1))));
  });
});

describe('session token', () => {
  test('登出後原 session token 失效', async () => {
    const token = await loginToken((await seedCoach()).line.sub);
    expect((await me(token)).status).toBe(200);

    const logout = await call('/auth/logout', { method: 'POST', token });
    // 文件沒有寫成功時是 200 或 204
    expect([200, 204]).toContain(logout.status);
    expectUnauthenticated(await me(token));
  });

  test('資料庫只存 session token 的雜湊，找不到原文', async () => {
    const { line } = await seedCoach();
    const token = await loginToken(line.sub);
    const rows = await sql<{ row: string }>(
      'SELECT s::text AS row FROM auth_sessions s JOIN line_users u ON u.id = s.line_user_ref WHERE u.line_user_id = $1',
      [line.sub],
    );
    expect(rows).toHaveLength(1);
    for (const part of [token, ...token.split('.')]) expect(rows[0]?.row).not.toContain(part);
  });

  test('簽章不符的 session token 不查資料庫就回 401', async () => {
    const forged = forge(await loginToken((await seedCoach()).line.sub));
    for (const token of [forged, 'not-a-token']) {
      expectUnauthenticated(await call('/me', { token, env: envWithoutDb }));
    }
  });

  test('更換 TOKEN_MAC_KEY 後，舊的 session token 失效', async () => {
    const token = await loginToken((await seedCoach()).line.sub);
    const env = { ...localEnv, TOKEN_MAC_KEY: 'another-test-mac-key-not-a-secret' };
    expectUnauthenticated(await call('/me', { token, env }));
  });
});

/** 直接改資料、不刪 auth_sessions，確認每次請求都重新檢查；07〈P2〉只要求 401 或 403。 */
describe('身分失效後原 session 立即失效', () => {
  const expectRevoked = async (token: string) => expect([401, 403]).toContain((await me(token)).status);

  test('教練被取消資格：教練 session 失效，其學員的 session 仍有效', async () => {
    const coach = await seedCoach();
    const student = await seedStudent(coach.id);
    const coachToken = await loginToken(coach.line.sub);
    const studentToken = await loginToken(student.line.sub);
    expect((await me(coachToken)).status).toBe(200);
    await setCoachStatus(coach.id, 'revoked');

    await expectRevoked(coachToken);
    expect((await me(studentToken)).status).toBe(200);
  });

  test('學員被停用後原 session 失效', async () => {
    const student = await seedStudent((await seedCoach()).id);
    const token = await loginToken(student.line.sub);
    expect((await me(token)).status).toBe(200);
    await setStudentStatus(student.id, 'disabled');
    await expectRevoked(token);
  });

  test.each([
    ['解除綁定', async () => null],
    ['改綁其他 LINE', async () => (await seedLineUser()).id],
  ])('學員%s後原 session 失效', async (_, nextLineUserRef) => {
    const student = await seedStudent((await seedCoach()).id);
    const token = await loginToken(student.line.sub);
    expect((await me(token)).status).toBe(200);
    await sql('UPDATE students SET line_user_ref = $2 WHERE id = $1', [student.id, await nextLineUserRef()]);
    await expectRevoked(token);
  });
});
