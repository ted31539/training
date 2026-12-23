/** 登入流程（05-architecture.md〈B4. 登入與授權〉）：Playwright 不容易重現的情況。 */
import { createHash } from 'node:crypto';
import type { Identity, MeResponse } from '@coach/shared';
import { describe, expect, test, vi } from 'vitest';
import { ApiError, type RequestOptions } from '../src/lib/api-client.ts';
import { createAuth } from '../src/lib/auth.ts';

const coach: Identity = { type: 'coach', coachId: 'coach-1' };
const studentOption = { type: 'student', studentId: 'student-1', coachName: '教練 A' } as const;
const student: Identity = { type: 'student', studentId: 'student-1' };
const direct = { sessionToken: 'direct', role: 'coach', identity: coach };
const choices = { identities: [coach, studentOption], lastIdentity: null, loginTicket: 'ticket' };

class FakeStorage {
  items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

function setup({ url = 'http://localhost/', inClient = true, loggedIn = true, stored = '' } = {}) {
  const page = {
    location: { href: url, search: new URL(url).search },
    history: { state: null, replaceState: vi.fn() },
    localStorage: new FakeStorage(),
    sessionStorage: new FakeStorage(),
  };
  if (stored) page.localStorage.setItem('sessionToken', stored);
  const liff = {
    init: vi.fn(async () => {}),
    isLoggedIn: () => loggedIn,
    login: vi.fn(),
    getDecodedIDToken: () => ({ sub: 'sub-1' }),
    isInClient: () => inClient,
  };
  const respond = vi.fn<(path: string, options?: RequestOptions) => Promise<unknown>>(async () => direct);
  const fetchMe = vi.fn<() => Promise<MeResponse>>();
  const clearLocalData = vi.fn();
  const auth = createAuth({
    liff,
    liffId: 'liff-id',
    credential: () => ({ idToken: 'id-token' }),
    request: <T>(path: string, options?: RequestOptions) => respond(path, options) as Promise<T>,
    fetchMe,
    track: (run) => run(),
    clearLocalData,
    window: page,
  });
  const start = async () => {
    await auth.init();
    await auth.begin();
  };
  return { auth, page, liff, respond, fetchMe, clearLocalData, start };
}
type Setup = ReturnType<typeof setup>;

const me = (sub: string): MeResponse => ({
  role: 'coach',
  identity: coach,
  lineSubHash: createHash('sha256').update(sub).digest('hex'),
  minClientBuild: null,
});
const unauthenticated = () => new ApiError(401, 'UNAUTHENTICATED', '登入失敗');

describe('啟動', () => {
  test('LINE 內 token 存 localStorage；外部瀏覽器改存 sessionStorage', async () => {
    const inLine = setup();
    await inLine.start();
    expect(inLine.page.localStorage.getItem('sessionToken')).toBe('direct');
    expect(inLine.page.sessionStorage.items.size).toBe(0);

    const external = setup({ inClient: false });
    await external.start();
    expect(external.page.sessionStorage.getItem('sessionToken')).toBe('direct');
    expect(external.page.localStorage.items.size).toBe(0);
  });

  test('已有 session 且是同一個 LINE 帳號：不呼叫 /auth/line', async () => {
    const { auth, start, fetchMe, respond } = setup({ stored: 'saved' });
    fetchMe.mockResolvedValue(me('sub-1'));
    await start();
    expect(auth.getState()).toEqual({ status: 'ready', identity: coach });
    expect(auth.currentSession()?.token).toBe('saved');
    expect(respond).not.toHaveBeenCalled();
  });

  test('lineSubHash 不一致（手機換了 LINE 帳號）：清除 session 與本機資料後重新登入', async () => {
    const { auth, page, start, fetchMe, clearLocalData } = setup({ stored: 'other-person' });
    fetchMe.mockResolvedValue(me('sub-2'));
    await start();
    expect(clearLocalData).toHaveBeenCalled();
    expect(auth.currentSession()?.token).toBe('direct');
    expect(page.localStorage.getItem('sessionToken')).toBe('direct');
  });

  test('/me 因斷線失敗：顯示錯誤，但保留 token 供下次使用', async () => {
    const { auth, page, start, fetchMe } = setup({ stored: 'saved' });
    fetchMe.mockRejectedValue(new TypeError('Failed to fetch'));
    await start();
    expect(auth.getState()).toEqual({ status: 'error', message: '無法登入，請稍後再開啟' });
    expect(page.localStorage.getItem('sessionToken')).toBe('saved');
  });

  test('/auth/line 回 401：顯示錯誤頁，不再重試、不重新導向 LINE 登入', async () => {
    const { auth, liff, start, respond } = setup();
    respond.mockRejectedValue(unauthenticated());
    await start();
    expect(auth.getState()).toMatchObject({ status: 'error' });
    expect(respond).toHaveBeenCalledTimes(1);
    expect(liff.login).not.toHaveBeenCalled();
  });

  test('liff.init 失敗：錯誤頁', async () => {
    const { auth, liff, start } = setup();
    liff.init.mockRejectedValue(new Error('liff'));
    await start();
    expect(auth.getState()).toMatchObject({ status: 'error' });
  });
});

describe('邀請碼', () => {
  const url = 'http://localhost/?invite=secret';

  test('liff.init 完成後才一次清除網址；邀請碼只送一次，不寫入任何儲存空間', async () => {
    const { auth, page, liff, start, respond } = setup({ url, stored: 'saved' });
    liff.init.mockImplementation(async () => expect(page.history.replaceState).not.toHaveBeenCalled());
    await start();
    expect(page.history.replaceState).toHaveBeenCalledTimes(1);
    expect(page.history.replaceState).toHaveBeenCalledWith(null, '', '/');
    // 已有 session 也要呼叫 /auth/line 才會核銷
    expect(respond).toHaveBeenCalledWith('/auth/line', expect.objectContaining({ body: expect.objectContaining({ inviteToken: 'secret' }) }));
    for (const storage of [page.localStorage, page.sessionStorage]) {
      expect([...storage.items.values()].join()).not.toContain('secret');
    }

    respond.mockResolvedValue(choices);
    await auth.switchIdentity();
    expect(respond.mock.lastCall![1]!.body).toMatchObject({ inviteToken: undefined, forceSelect: true });
  });

  test('還沒登入 LINE：帶著原網址去登入，不先清除邀請碼', async () => {
    const { liff, page, start, respond } = setup({ url, loggedIn: false });
    await start();
    expect(liff.login).toHaveBeenCalledWith({ redirectUri: url });
    expect(page.history.replaceState).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });
});

describe('切換身分', () => {
  async function selecting(): Promise<Setup> {
    const env = setup();
    await env.start();
    env.respond.mockResolvedValue(choices);
    await env.auth.switchIdentity();
    expect(env.auth.getState()).toMatchObject({ status: 'select', loginTicket: 'ticket' });
    env.clearLocalData.mockClear();
    env.respond.mockClear();
    return env;
  }

  test('選好後清除本機資料，再以舊 token 登出；登出失敗不影響切換', async () => {
    const { auth, page, respond, clearLocalData } = await selecting();
    respond.mockImplementation(async (path) => {
      if (path === '/auth/logout') throw new TypeError('Failed to fetch');
      return { sessionToken: 'student-token', role: 'student' };
    });
    await auth.select(studentOption);
    expect(respond.mock.calls).toEqual([
      ['/auth/select', { method: 'POST', body: { loginTicket: 'ticket', identity: student } }],
      ['/auth/logout', { method: 'POST', token: 'direct' }],
    ]);
    expect(auth.getState()).toEqual({ status: 'ready', identity: student });
    expect(page.localStorage.getItem('sessionToken')).toBe('student-token');
    expect(clearLocalData).toHaveBeenCalled();
  });

  test('/auth/select 斷線：保留原本的 session 與清單，可以再選；不登出', async () => {
    const { auth, page, respond } = await selecting();
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(auth.select(studentOption)).rejects.toThrow();
    expect(auth.getState()).toMatchObject({ status: 'select' });
    expect(page.localStorage.getItem('sessionToken')).toBe('direct');
    expect(respond).toHaveBeenCalledTimes(1);
  });

  test('login ticket 逾時（401）：錯誤頁', async () => {
    const { auth, respond } = await selecting();
    respond.mockRejectedValue(unauthenticated());
    await auth.select(studentOption);
    expect(auth.getState()).toMatchObject({ status: 'error' });
  });

  test('取得清單失敗：丟出錯誤，目前身分不受影響', async () => {
    const { auth, start, respond } = setup();
    await start();
    respond.mockRejectedValue(new ApiError(429, 'RATE_LIMITED', '操作太頻繁，請稍後再試'));
    await expect(auth.switchIdentity()).rejects.toThrow('操作太頻繁');
    expect(auth.getState()).toEqual({ status: 'ready', identity: coach });
  });
});

describe('session 過期後重新登入', () => {
  test('同一個身分：不清除本機資料', async () => {
    const { auth, start, respond, clearLocalData } = setup();
    await start();
    respond.mockResolvedValue({ ...direct, sessionToken: 'renewed' });
    expect(await auth.relogin()).toEqual({ token: 'renewed', identity: coach });
    expect(clearLocalData).not.toHaveBeenCalled();
  });

  test('變成要選身分：清除舊身分的 session 與資料', async () => {
    const { auth, page, start, respond, clearLocalData } = setup();
    await start();
    respond.mockResolvedValue(choices);
    expect(await auth.relogin()).toBeUndefined();
    expect(auth.getState()).toMatchObject({ status: 'select' });
    expect(page.localStorage.getItem('sessionToken')).toBeNull();
    expect(clearLocalData).toHaveBeenCalled();
  });

  test('帳號已停用', async () => {
    const { auth, start, respond } = setup();
    await start();
    respond.mockResolvedValue({ identities: [], lastIdentity: null, blocked: 'student_disabled' });
    expect(await auth.relogin()).toBeUndefined();
    expect(auth.getState()).toEqual({ status: 'disabled' });
  });

  test('重新登入失敗：錯誤頁，不丟出例外', async () => {
    const { auth, start, respond } = setup();
    await start();
    respond.mockRejectedValue(unauthenticated());
    expect(await auth.relogin()).toBeUndefined();
    expect(auth.getState()).toEqual({ status: 'error', message: '無法登入，請稍後再開啟' });
  });
});
