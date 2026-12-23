/**
 * session token 與 login ticket：`<隨機 32 bytes>.<HMAC 簽章>`（見 05-architecture.md〈B4〉〈Session〉）。
 * 先驗簽章再查資料庫，偽造的 token 不會叫醒資料庫；資料庫只存雜湊，外洩也換不回 token。
 */
import { Buffer } from 'node:buffer';
import { InternalError } from '../errors.ts';

/** 簽章涵蓋種類，login ticket 不能當 session token 用。 */
type TokenKind = 'session' | 'ticket';

const encode = (value: string) => new TextEncoder().encode(value);

export async function sha256Hex(value: string): Promise<string> {
  return Buffer.from(await crypto.subtle.digest('SHA-256', encode(value))).toString('hex');
}

async function importKey(secret: string | undefined, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  // 金鑰太短可以離線猜出來，之後任何人都能偽造 token
  if (!secret || secret.length < 32) throw new InternalError('TOKEN_MAC_KEY 沒有設定或少於 32 字元');
  return crypto.subtle.importKey('raw', encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function issueToken(secret: string | undefined, kind: TokenKind): Promise<{ token: string; hash: string }> {
  const random = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const signature = await crypto.subtle.sign('HMAC', await importKey(secret, 'sign'), encode(`${kind}.${random}`));
  return { token: `${random}.${Buffer.from(signature).toString('base64url')}`, hash: await sha256Hex(random) };
}

/**
 * 簽章正確時回傳存在資料庫的雜湊，否則 undefined。
 * 雜湊只算隨機部分：同一個簽章有多種編碼寫法，算整串會讓同一個 token 變成多個 key。
 */
export async function verifyToken(
  secret: string | undefined,
  kind: TokenKind,
  token: string,
): Promise<string | undefined> {
  const [, random, signature] = /^([\w-]{43})\.([\w-]{43})$/.exec(token) ?? [];
  if (!random || !signature) return undefined;
  const key = await importKey(secret, 'verify');
  const valid = await crypto.subtle.verify('HMAC', key, Buffer.from(signature, 'base64url'), encode(`${kind}.${random}`));
  return valid ? sha256Hex(random) : undefined;
}
