/** 實際接線：登入、API client、版本檢查一起運作時，重新載入不可打斷進行中的動作（05-architecture.md〈B8〉〈新版本〉）。 */
import type { Identity } from '@coach/shared';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@line/liff', () => ({
  default: {
    init: async () => {},
    isLoggedIn: () => true,
    login: () => {},
    getIDToken: () => 'id-token',
    getDecodedIDToken: () => ({ sub: 'sub-1' }),
    isInClient: () => true,
  },
}));

const coach: Identity = { type: 'coach', coachId: 'coach-1' };
const choices = { identities: [coach], lastIdentity: null, loginTicket: 'ticket' };
const OLD = '20261201000000abc1234';
const NEW = '20261215000000def5678';

const respond = (body: unknown, { status = 200, build = OLD } = {}) =>
  Response.json(body, { status, headers: { 'X-Build-Id': build } });
const session = (sessionToken: string, build?: string) =>
  respond({ sessionToken, role: 'coach', identity: coach }, { build });
const expired = (build?: string) => respond({ error: { code: 'SESSION_EXPIRED', message: '' } }, { status: 401, build });

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const events: string[] = [];
const reload = vi.fn(() => void events.push('reload'));

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      events.push(`store ${value}`);
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  };
};

/** 載入一份全新的 App（模組內有狀態）。 */
async function load(storages: PropertyDescriptorMap = {}) {
  const page = Object.defineProperties(
    {
      location: { href: 'http://localhost/', search: '', reload },
      history: { state: null, replaceState: () => {} },
    },
    { localStorage: { value: memoryStorage() }, sessionStorage: { value: memoryStorage() }, ...storages },
  ) as unknown as Window;
  vi.stubGlobal('window', page);
  vi.stubGlobal('location', page.location);
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, get: () => page[name] });
  }
  vi.resetModules();
  return import('../src/app-services.ts');
}

async function signedIn() {
  fetchMock.mockImplementation(async () => session('old'));
  const app = await load();
  await app.auth.init();
  await app.auth.begin();
  expect(app.auth.getState().status).toBe('ready');
  events.length = 0;
  return app;
}

/** 讓已完成的 promise 後續都跑完。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  events.length = 0;
  reload.mockClear();
  fetchMock.mockReset();
  vi.stubGlobal('__BUILD_ID__', OLD);
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('換版時的重新載入', () => {
  test('切換身分時 /auth/line 帶新 build id：清單照常顯示，選好後才重新載入', async () => {
    const { auth, appVersion } = await signedIn();
    fetchMock.mockImplementation(async () => respond(choices, { build: NEW }));
    await auth.switchIdentity();
    await settle();
    appVersion.onForeground();
    expect(auth.getState().status).toBe('select');
    expect(reload).not.toHaveBeenCalled();

    // 換版後每個端點都回報新的 build id
    fetchMock.mockImplementation(async (url) =>
      url === '/api/auth/logout'
        ? new Response(null, { status: 204, headers: { 'X-Build-Id': NEW } })
        : respond({ sessionToken: 'chosen', role: 'coach' }, { build: NEW }),
    );
    await auth.select(coach as never);
    await settle();
    expect(events.filter((event) => event !== 'store 1')).toEqual(['store chosen', 'reload']);
  });

  test('寫入遇 401 自動重新登入：新 token 存好、原請求重送完成後才重新載入', async () => {
    const { request } = await signedIn();
    fetchMock.mockImplementation(async (url, init) => {
      if (url === '/api/auth/line') return session('new', NEW);
      if (new Headers(init.headers).get('Authorization') === 'Bearer old') return expired(NEW);
      await settle();
      events.push('retried');
      return respond({ saved: true }, { build: NEW });
    });
    expect(await request('/coach/x', { method: 'POST' })).toEqual({ saved: true });
    await settle();
    expect(events.filter((event) => event !== 'store 1')).toEqual(['store new', 'retried', 'reload']);
  });

  test('另一個寫入還在進行：先完成的請求不觸發重新載入', async () => {
    const { request } = await signedIn();
    let finish!: () => void;
    fetchMock.mockImplementation(async (url) => {
      if (url === '/api/slow') await new Promise<void>((resolve) => (finish = resolve));
      return respond({}, { build: NEW });
    });
    const slow = request('/slow', { method: 'POST' });
    await request('/fast');
    await settle();
    expect(reload).not.toHaveBeenCalled();
    finish();
    await slow;
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

test('選身分清單顯示時，晚到的 401 不重新登入，清單保留', async () => {
  const { auth, request } = await signedIn();
  let answerLate!: (response: Response) => void;
  fetchMock.mockImplementation((url) =>
    url === '/api/late' ? new Promise((resolve) => (answerLate = resolve)) : Promise.resolve(respond(choices)),
  );
  const late = request('/late');
  await auth.switchIdentity();
  fetchMock.mockClear();
  answerLate(expired());
  await expect(late).rejects.toMatchObject({ status: 401 });
  expect(auth.getState().status).toBe('select');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('重新登入的結果比選身分清單晚到：清單保留', async () => {
  const { auth, request } = await signedIn();
  let answerRelogin!: (response: Response) => void;
  fetchMock.mockImplementation((url, init) => {
    if (url !== '/api/auth/line') return Promise.resolve(expired());
    return String(init.body).includes('forceSelect')
      ? Promise.resolve(respond(choices))
      : new Promise((resolve) => (answerRelogin = resolve));
  });
  const late = expect(request('/late')).rejects.toMatchObject({ status: 401 });
  await settle();
  await auth.switchIdentity();
  answerRelogin(session('relogin'));
  await late;
  expect(auth.getState().status).toBe('select');
});

test('瀏覽器封鎖 localStorage 與 sessionStorage：改存記憶體，仍能登入與送請求', async () => {
  const blocked = {
    get() {
      throw new DOMException('blocked', 'SecurityError');
    },
  };
  fetchMock.mockImplementation(async () => session('in-memory', NEW));
  const { auth, request } = await load({ localStorage: blocked, sessionStorage: blocked });
  await auth.init();
  await auth.begin();
  expect(auth.getState()).toEqual({ status: 'ready', identity: coach });
  await request('/x');
  expect(new Headers(fetchMock.mock.lastCall![1].headers).get('Authorization')).toBe('Bearer in-memory');
  await settle();
  // 記不住重載過，自動重載會變成無限迴圈
  expect(reload).not.toHaveBeenCalled();
});
