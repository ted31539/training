/** TOKEN_MAC_KEY 太短就不簽也不驗（05-architecture.md〈B4〉〈Session〉）。 */
import { expect, test } from 'vitest';
import { issueToken, verifyToken } from '../src/auth/token.ts';
import { InternalError } from '../src/errors.ts';

const valid = 'k'.repeat(32);

test.each([
  ['沒有設定', undefined],
  ['空字串', ''],
  ['31 字元', 'k'.repeat(31)],
])('TOKEN_MAC_KEY %s：簽發與驗證都丟 InternalError', async (_, secret) => {
  const { token } = await issueToken(valid, 'session');
  await expect(issueToken(secret, 'session')).rejects.toBeInstanceOf(InternalError);
  await expect(verifyToken(secret, 'session', token)).rejects.toBeInstanceOf(InternalError);
});

test('TOKEN_MAC_KEY 32 字元可用', async () => {
  const { token, hash } = await issueToken(valid, 'session');
  expect(await verifyToken(valid, 'session', token)).toBe(hash);
});
