/** 預設拒絕、角色授權、多租戶（05-architecture.md〈B4. 登入與授權〉）。路徑取自 04-api-spec.md〈B7. API〉。 */
import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { call, expectUnauthenticated, loginToken } from './helpers/api.ts';
import { seedCoach, seedStudent, sql } from './helpers/seed.ts';

const coachRequests: [string, string][] = [
  ['GET', '/coach/students'],
  ['POST', '/coach/students'],
  ['GET', `/coach/students/${randomUUID()}`],
  ['GET', '/coach/settings'],
  ['POST', '/coach/sync'],
];
const studentRequests: [string, string][] = [
  ['GET', '/student/summary'],
  ['GET', '/student/logs'],
];

const send = (method: string, path: string, token?: string) =>
  call(path, { method, token, ...(method === 'POST' && { body: {} }) });

describe('預設拒絕', () => {
  test.each([['GET', '/me'], ...coachRequests, ...studentRequests])(
    '沒有 session 時 %s %s 回 401',
    async (method, path) => {
      expectUnauthenticated(await send(method, path));
    },
  );
});

describe('角色', () => {
  test('ISO-2 學員 session 呼叫教練端 API 一律回 403', async () => {
    const coach = await seedCoach();
    const student = await seedStudent(coach.id);
    const token = await loginToken(student.line.sub);

    for (const [method, path] of [...coachRequests, ['GET', `/coach/students/${student.id}`] as const]) {
      const { status, body } = await send(method, path, token);
      expect(status, `${method} ${path}`).toBe(403);
      expect(body.error.code).toBe('FORBIDDEN_ROLE');
    }
  });

  test('教練 session 呼叫學員端 API 回 403，呼叫教練端 API 不會被角色檢查擋下', async () => {
    const token = await loginToken((await seedCoach()).line.sub);

    for (const [method, path] of studentRequests) {
      const { status, body } = await send(method, path, token);
      expect(status, `${method} ${path}`).toBe(403);
      expect(body.error.code).toBe('FORBIDDEN_ROLE');
    }
    expect([401, 403]).not.toContain((await send('GET', '/coach/students', token)).status);
  });
});

describe('多租戶', () => {
  // GET /coach/students/:id 在階段 2 實作：階段 1 只能確認回 404，階段 2 起才驗到真正的租戶過濾
  test('ISO-1 教練 A 查看教練 B 的學員回 404', async () => {
    const [coachA, coachB] = [await seedCoach(), await seedCoach()];
    const student = await seedStudent(coachB.id);
    const token = await loginToken(coachA.line.sub);

    const { status, body, text } = await send('GET', `/coach/students/${student.id}`, token);
    expect(status).toBe(404);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(text).not.toContain(student.name);
  });

  test('ISO-1 資料庫以複合外鍵拒絕把教練 B 的學員掛到教練 A 底下', async () => {
    const [coachA, coachB] = [await seedCoach(), await seedCoach()];
    const student = await seedStudent(coachB.id);
    await loginToken(student.line.sub);

    await expect(
      sql('UPDATE auth_sessions SET coach_id = $1 WHERE student_id = $2', [coachA.id, student.id]),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
