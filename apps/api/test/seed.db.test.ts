/** 種子帳號登入後的結果（07-test-plan.md〈端對端測試（Playwright）〉登入）。 */
import { beforeAll, expect, test } from 'vitest';
import { E2E_NOW, SEED_SUBS } from '../../../scripts/seed/constants.ts';
import { seed } from '../../../scripts/seed/index.ts';
import { testDatabaseUrl } from '../../../test/db/setup.ts';
import { login } from './helpers/api.ts';
import { sql } from './helpers/seed.ts';

beforeAll(async () => {
  // 本地開發可能重複執行 pnpm db:seed
  await seed(testDatabaseUrl, new Date(E2E_NOW));
  await seed(testDatabaseUrl, new Date(E2E_NOW));
});

test('重複執行 seed 不會產生重複資料', async () => {
  const count = async (table: string) => (await sql(`SELECT 1 FROM ${table}`)).length;
  expect(await count('line_users')).toBe(Object.keys(SEED_SUBS).length);
  expect(await count('coaches')).toBe(3);
  expect(await count('students')).toBe(3);
});

test.each([
  ['教練 A', SEED_SUBS.coachA, 'coach'],
  ['教練 B', SEED_SUBS.coachB, 'coach'],
  ['已綁定學員', SEED_SUBS.boundStudent, 'student'],
])('%s直接登入', async (_, sub, role) => {
  expect((await login(sub)).body).toMatchObject({ sessionToken: expect.any(String), role });
});

test('同時是教練與學員者要選身分', async () => {
  const { body } = await login(SEED_SUBS.coachAndStudent);
  expect(body.identities.map(({ type }: { type: string }) => type).toSorted()).toEqual(['coach', 'student']);
});

test('未核准者與已停用學員不能登入', async () => {
  expect((await login(SEED_SUBS.unapproved)).body).toMatchObject({ identities: [], lineUserId: SEED_SUBS.unapproved });
  expect((await login(SEED_SUBS.disabledStudent)).body).toMatchObject({ identities: [], blocked: 'student_disabled' });
});
