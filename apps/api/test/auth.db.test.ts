/** POST /auth/line 的各分支、GET /me（05-architecture.md〈B4. 登入與授權〉、07-test-plan.md〈P2. 測試要求〉）。 */
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import {
  at,
  call,
  days,
  envWithout,
  expectBlocked,
  expectRefused,
  localEnv,
  login,
  loginToken,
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

const studentIds = (identities: { type: string; studentId?: string }[]) =>
  identities
    .filter((identity) => identity.type === 'student')
    .map((identity) => identity.studentId)
    .toSorted();

describe('/auth/line 直接回 session', () => {
  test('C1-1 已核准教練登入直接取得教練 session，之後再開也自動進入', async () => {
    const coach = await seedCoach();

    for (const now of [at(0), at(days(1))]) {
      const { status, body } = await login(coach.line.sub, { now });
      expect(status).toBe(200);
      expect(body).toMatchObject({ role: 'coach', identity: { type: 'coach', coachId: coach.id } });
      expect(body).not.toHaveProperty('loginTicket');
      expect((await call('/me', { token: body.sessionToken, now })).status).toBe(200);
    }
  });

  test('只有一個學員身分時直接回學員 session', async () => {
    const student = await seedStudent((await seedCoach()).id);

    const { status, body } = await login(student.line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({ role: 'student', identity: { type: 'student', studentId: student.id } });
    expect((await call('/me', { token: body.sessionToken })).status).toBe(200);
  });

  test('教練身分可用、學員身分已停用時，直接進入教練身分', async () => {
    const coach = await seedCoach();
    await seedStudent((await seedCoach()).id, coach.line, 'disabled');

    const { status, body } = await login(coach.line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      sessionToken: expect.any(String),
      role: 'coach',
      identity: { type: 'coach', coachId: coach.id },
    });
    expect(body).not.toHaveProperty('blocked');
  });
});

describe('/auth/line 需要選身分', () => {
  test('多個身分且沒有記住的身分時，回選擇清單與 login ticket，不發 session', async () => {
    const line = await seedLineUser();
    const own = await seedCoach(line);
    const other = await seedCoach();
    const student = await seedStudent(other.id, line);

    const { status, body, text } = await login(line.sub);
    expect(status).toBe(200);
    expect(body).not.toHaveProperty('sessionToken');
    expect(body.loginTicket).toEqual(expect.any(String));
    expect(body.identities).toHaveLength(2);
    expect(body.identities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'coach', coachId: own.id }),
        expect.objectContaining({ type: 'student', studentId: student.id, coachName: other.name }),
      ]),
    );
    expect(text).not.toContain('lineUserId');
    expect(await countSessions(line.sub)).toBe(0);
  });

  test('只有一個身分但帶 forceSelect:true 時，仍回選擇清單', async () => {
    const coach = await seedCoach();

    const { status, body } = await login(coach.line.sub, { forceSelect: true });
    expect(status).toBe(200);
    expect(body).not.toHaveProperty('sessionToken');
    expect(body.loginTicket).toEqual(expect.any(String));
    expect(body.identities).toEqual([expect.objectContaining({ type: 'coach', coachId: coach.id })]);
    expect(await countSessions(coach.line.sub)).toBe(0);
  });

  test('記住的學員身分被停用後，不發 session，改回其餘身分的清單', async () => {
    const line = await seedLineUser();
    const remembered = await seedStudent((await seedCoach()).id, line);
    const second = await seedStudent((await seedCoach()).id, line);
    const third = await seedStudent((await seedCoach()).id, line);
    const list = await login(line.sub);
    const chosen = await select(list.body.loginTicket, { type: 'student', studentId: remembered.id });
    expect(chosen.status).toBe(200);
    expect((await login(line.sub)).body).toMatchObject({ identity: { studentId: remembered.id } });
    await setStudentStatus(remembered.id, 'disabled');

    const { status, body } = await login(line.sub);
    expect(status).toBe(200);
    expect(body).not.toHaveProperty('sessionToken');
    expect(body.loginTicket).toEqual(expect.any(String));
    expect(body.identities).toHaveLength(2);
    expect(studentIds(body.identities)).toEqual([second.id, third.id].toSorted());
  });

  test('記住的教練身分被取消資格後，不發 session，清單不含教練身分', async () => {
    const line = await seedLineUser();
    const coach = await seedCoach(line);
    const first = await seedStudent((await seedCoach()).id, line);
    const second = await seedStudent((await seedCoach()).id, line);
    const list = await login(line.sub);
    const chosen = await select(list.body.loginTicket, { type: 'coach', coachId: coach.id });
    expect(chosen.status).toBe(200);
    expect((await login(line.sub)).body).toMatchObject({ identity: { coachId: coach.id } });
    await setCoachStatus(coach.id, 'revoked');

    const { status, body } = await login(line.sub);
    expect(status).toBe(200);
    expect(body).not.toHaveProperty('sessionToken');
    expect(body.loginTicket).toEqual(expect.any(String));
    expect(body.identities).toHaveLength(2);
    expect(studentIds(body.identities)).toEqual([first.id, second.id].toSorted());
  });
});

describe('/auth/line 沒有可用身分', () => {
  test('未核准的 LINE 帳號：identities 為空，回傳 LINE 識別碼，不發 session 與 login ticket', async () => {
    const sub = newSub();

    const { status, body } = await login(sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({ identities: [], lineUserId: sub });
    for (const key of ['sessionToken', 'loginTicket', 'blocked']) expect(body).not.toHaveProperty(key);
    expect(await countLineUsers(sub)).toBe(1);
    expect(await countSessions(sub)).toBe(0);
  });

  test('教練被取消資格後再登入，視為未核准', async () => {
    const coach = await seedCoach();
    await loginToken(coach.line.sub);
    await setCoachStatus(coach.id, 'revoked');

    const { status, body } = await login(coach.line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({ identities: [], lineUserId: coach.line.sub });
    for (const key of ['sessionToken', 'loginTicket', 'blocked']) expect(body).not.toHaveProperty(key);
  });

  test('只剩被停用的學員身分：回 blocked，不含 LINE 識別碼、session、login ticket', async () => {
    const student = await seedStudent((await seedCoach()).id);
    await loginToken(student.line.sub);
    await setStudentStatus(student.id, 'disabled');

    const { status, body, text } = await login(student.line.sub);
    expect(status).toBe(200);
    expect(body).toMatchObject({ identities: [], blocked: 'student_disabled' });
    for (const key of ['sessionToken', 'loginTicket', 'lineUserId']) expect(body).not.toHaveProperty(key);
    expect(text).not.toContain(student.line.sub);
  });
});

describe('LINE 資料與回應內容', () => {
  test('每次登入更新 last_login_at 與 picture_url', async () => {
    const sub = newSub();
    const read = () => sql('SELECT last_login_at, picture_url FROM line_users WHERE line_user_id = $1', [sub]);
    const [first, second] = ['https://profile.line-scdn.net/first', 'https://profile.line-scdn.net/second'];

    await login(sub, { picture: first });
    expect(await read()).toEqual([{ last_login_at: at(0), picture_url: first }]);

    await login(sub, { picture: second, now: at(days(3)) });
    expect(await read()).toEqual([{ last_login_at: at(days(3)), picture_url: second }]);
  });

  test('學員身分的 /auth/line、/auth/select、/me 回應不含 lineUserId、備註、可預約時間', async () => {
    const student = await seedStudent((await seedCoach()).id);
    const { sub } = student.line;

    const direct = await login(sub);
    const list = await login(sub, { forceSelect: true });
    const chosen = await select(list.body.loginTicket, { type: 'student', studentId: student.id });
    const me = await call('/me', { token: chosen.body.sessionToken });

    for (const response of [direct, list, chosen, me]) {
      expect(response.status).toBe(200);
      for (const secret of ['lineUserId', 'avatarUrl', sub, student.privateNote, student.availableTimes]) {
        expect(response.text).not.toContain(secret);
      }
    }
  });

  test('/me 回傳 lineSubHash 與 minClientBuild；只有教練身分另有 lineUserId', async () => {
    const coach = await seedCoach();
    const student = await seedStudent(coach.id);

    for (const { line } of [coach, student]) {
      const { status, body } = await call('/me', { token: await loginToken(line.sub) });
      expect(status).toBe(200);
      // 05 只寫 SHA-256，沒有指定編碼
      const hash = createHash('sha256').update(line.sub).digest();
      expect([hash.toString('hex'), hash.toString('base64'), hash.toString('base64url')]).toContain(body.lineSubHash);
      expect(body).toHaveProperty('minClientBuild');
      expect(body.lineUserId).toBe(line === coach.line ? line.sub : undefined);
    }
  });

  test('/auth/line 夾帶未列出的欄位回 400 VALIDATION_ERROR', async () => {
    const coach = await seedCoach();
    const response = await call('/auth/line', {
      body: { devUser: { sub: coach.line.sub, name: '測試使用者' }, coachId: coach.id },
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

/** 假 LINE：以 LINE_API_BASE 指向它（見 05-architecture.md〈B3〉變數表）。 */
describe('AUTH_MODE=line 以假 LINE 驗證 ID token', () => {
  const channelId = String(localEnv.LINE_LOGIN_CHANNEL_ID);
  const nowSeconds = at(0).getTime() / 1000;
  const tokens = new Map<string, { sub: string; aud: string; exp: number }>();
  let requests: Record<string, string>[] = [];
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const form = Object.fromEntries(new URLSearchParams(raw));
      requests.push(form);
      const reply = (status: number, body: unknown) =>
        response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      const invalid = (error_description: string) => reply(400, { error: 'invalid_request', error_description });

      if (request.method !== 'POST' || request.url !== '/oauth2/v2.1/verify') return reply(404, {});
      const token = tokens.get(form.id_token ?? '');
      if (!token) return invalid('Invalid IdToken.');
      if (token.aud !== form.client_id) return invalid('Invalid IdToken Audience.');
      if (token.exp <= nowSeconds) return invalid('IdToken expired.');
      reply(200, {
        iss: 'https://access.line.me',
        ...token,
        iat: token.exp - 3600,
        name: '王小明',
        picture: 'https://profile.line-scdn.net/fake',
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  afterEach(() => {
    requests = [];
    vi.unstubAllGlobals();
  });

  const issue = (sub: string, { aud = channelId, expiresIn = 3600 } = {}) => {
    const idToken = `id-token-${sub}`;
    tokens.set(idToken, { sub, aud, exp: nowSeconds + expiresIn });
    return idToken;
  };
  const lineEnv = () => ({ ...localEnv, AUTH_MODE: 'line', LINE_API_BASE: base });

  test('有效的 ID token：以 LINE 回傳的 sub 登入', async () => {
    const coach = await seedCoach();
    const idToken = issue(coach.line.sub);

    const { status, body } = await call('/auth/line', { body: { idToken }, env: lineEnv() });
    expect(status).toBe(200);
    expect(body).toMatchObject({
      sessionToken: expect.any(String),
      role: 'coach',
      identity: { type: 'coach', coachId: coach.id },
    });
    expect(requests).toEqual([{ id_token: idToken, client_id: channelId }]);
    expect(await sql('SELECT picture_url FROM line_users WHERE id = $1', [coach.line.id])).toEqual([
      { picture_url: 'https://profile.line-scdn.net/fake' },
    ]);
  });

  test.each([
    ['過期', { expiresIn: -60 }],
    ['channel 不符', { aud: '9999999999' }],
  ])('ID token %s：拒絕登入，不寫入任何資料', async (_, options) => {
    const sub = newSub();
    expectRefused(await call('/auth/line', { body: { idToken: issue(sub, options) }, env: lineEnv() }));
    expect(requests).toHaveLength(1);
    expect(await countLineUsers(sub)).toBe(0);
  });

  test.each([
    ['VARS_PROFILE=tunnel', () => ({ ...lineEnv(), VARS_PROFILE: 'tunnel' })],
    ['APP_ENV=production', () => ({ ...lineEnv(), APP_ENV: 'production' })],
    ['APP_ENV=staging', () => ({ ...lineEnv(), APP_ENV: 'staging' })],
    ['缺少 APP_ENV', () => ({ ...envWithout('APP_ENV'), AUTH_MODE: 'line', LINE_API_BASE: base })],
  ])('%s 忽略 LINE_API_BASE 覆寫，假 LINE 簽發的 token 不能登入', async (_, env) => {
    const sub = newSub();
    const realFetch = globalThis.fetch;
    // 不連真正的 LINE：假 LINE 以外的網址一律當作驗證失敗
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) =>
      new Request(...args).url.startsWith(base)
        ? realFetch(...args)
        : Response.json({ error: 'invalid_request' }, { status: 400 }),
    );

    expectBlocked(await call('/auth/line', { body: { idToken: issue(sub) }, env: env() }));
    expect(requests).toEqual([]);
    expect(await countLineUsers(sub)).toBe(0);
  });
});
