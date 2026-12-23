/**
 * 登入流程（見 05-architecture.md〈B4. 登入與授權〉）：
 * init（LIFF 初始化）→ begin（沿用已存的 session，或以 LINE 登入）→ ready／select／unapproved／disabled／error。
 * 不依賴 React；畫面以 subscribe、getState 讀取狀態。
 */
import type { AuthLineResponse, AuthSelectResponse, Identity, IdentityOption, MeResponse } from '@coach/shared';
import { ApiError, type ApiRequest, loginErrorMessage, type Session } from './api-client.ts';
import { isSameIdentity } from './identity.ts';
import { readInvite, withoutInvite } from './invite.ts';

export type AuthState =
  /** LIFF 初始化中；LINE 可能正在轉址，還不能決定顯示哪一頁。 */
  | { status: 'init' }
  /** LIFF 已就緒，尚未登入（隱私說明頁停在這裡）。 */
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; identity: Identity }
  | { status: 'select'; identities: IdentityOption[]; loginTicket: string }
  | { status: 'unapproved'; lineUserId: string }
  | { status: 'disabled' }
  | { status: 'error'; message: string };

export interface AuthDeps {
  liff: {
    init(config: { liffId: string }): Promise<void>;
    isLoggedIn(): boolean;
    login(config: { redirectUri: string }): void;
    getDecodedIDToken(): { sub?: string } | null;
    isInClient(): boolean;
  };
  liffId: string;
  /** `POST /auth/line` 用來證明身分的欄位。 */
  credential(): { idToken: string } | { devUser: unknown };
  request: ApiRequest;
  fetchMe(): Promise<MeResponse>;
  /** 登入動作執行期間登記為進行中（見 activity.ts）。 */
  track<T>(run: () => Promise<T>): Promise<T>;
  /** 清除這個身分留在本機的資料（TanStack Query 快取；階段 6 加上 IndexedDB）。 */
  clearLocalData(): void;
  window: {
    location: Pick<Location, 'href' | 'search'>;
    history: Pick<History, 'state' | 'replaceState'>;
    localStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
    sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  };
}

const TOKEN_KEY = 'sessionToken';

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createAuth({ liff, liffId, credential, request, fetchMe, track, clearLocalData, window }: AuthDeps) {
  let state: AuthState = { status: 'init' };
  const listeners = new Set<() => void>();
  let session: Session | undefined;
  /** 只放記憶體，不寫進任何儲存空間。 */
  let inviteToken: string | undefined;

  const getState = () => state;

  function setState(next: AuthState): void {
    state = next;
    listeners.forEach((listener) => listener());
  }

  /** 外部瀏覽器可能是共用電腦，關閉分頁就要登出。 */
  const storage = () => (liff.isInClient() ? window.localStorage : window.sessionStorage);

  function setSession(next: Session | undefined): void {
    if (session?.identity && !isSameIdentity(session.identity, next?.identity)) clearLocalData();
    session = next;
    if (next) storage().setItem(TOKEN_KEY, next.token);
    else storage().removeItem(TOKEN_KEY);
  }

  function enter(token: string, identity: Identity): Session {
    const next = { token, identity };
    setSession(next);
    setState({ status: 'ready', identity });
    return next;
  }

  function fail(error: unknown): void {
    // 只有 401 確定 session 已無效；斷線或伺服器錯誤時保留，下次開啟還能用
    if (error instanceof ApiError && error.status === 401) setSession(undefined);
    setState({ status: 'error', message: loginErrorMessage(error) });
  }

  /** 以 LINE 身分登入，並依 05-architecture.md〈登入結果的畫面判斷〉切換狀態。 */
  async function login(forceSelect?: true): Promise<Session | undefined> {
    const result = await request<AuthLineResponse>('/auth/line', {
      method: 'POST',
      body: { ...credential(), inviteToken, forceSelect },
    });
    inviteToken = undefined;
    // 自動重新登入的結果比選身分清單晚到：以清單為準
    if (!forceSelect && state.status === 'select') return undefined;
    if ('sessionToken' in result) return enter(result.sessionToken, result.identity);

    const { identities, loginTicket, blocked, lineUserId } = result;
    if (loginTicket) {
      // 切換身分時保留目前的 session，選好才換掉；其他情況舊 session 已經不能用
      if (!forceSelect) setSession(undefined);
      setState({ status: 'select', identities, loginTicket });
    } else {
      setSession(undefined);
      setState(blocked ? { status: 'disabled' } : { status: 'unapproved', lineUserId: lineUserId ?? '' });
    }
    return undefined;
  }

  /** 沿用上次的 session。目前的 LINE 帳號不是同一人時回 false。 */
  async function resume(token: string): Promise<boolean> {
    session = { token };
    const me = await fetchMe();
    const sub = liff.getDecodedIDToken()?.sub;
    if (!sub || (await sha256Hex(sub)) !== me.lineSubHash) {
      setSession(undefined);
      clearLocalData();
      return false;
    }
    // 不用參數的 token：`/me` 收到 401 時，session 可能已經換新
    enter(session.token, me.identity);
    return true;
  }

  async function begin(): Promise<void> {
    if (state.status !== 'idle') return;
    setState({ status: 'loading' });
    try {
      if (!liff.isLoggedIn()) {
        liff.login({ redirectUri: window.location.href });
        return;
      }
      const token = storage().getItem(TOKEN_KEY);
      // 帶邀請碼時一定要呼叫 /auth/line 才會核銷
      if (token && !inviteToken && (await resume(token))) return;
      await login();
    } catch (error) {
      // `/me` 的 401 可能已由重新登入處理成其他畫面（例：選身分）
      if (getState().status === 'loading') fail(error);
    }
  }

  async function select(option: IdentityOption): Promise<void> {
    if (state.status !== 'select') return;
    const identity: Identity =
      option.type === 'coach'
        ? { type: 'coach', coachId: option.coachId }
        : { type: 'student', studentId: option.studentId };
    const previous = session;
    try {
      const { sessionToken } = await request<AuthSelectResponse>('/auth/select', {
        method: 'POST',
        body: { loginTicket: state.loginTicket, identity },
      });
      // 先清掉舊身分的資料；選回同一個身分也重新載入
      setSession(undefined);
      enter(sessionToken, identity);
    } catch (error) {
      // ticket 只能用一次：401、403 之後再選也不會成功
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return fail(error);
      throw error;
    }
    if (previous) {
      // 撤銷舊 session；失敗不影響切換，它最後會自己過期
      void request('/auth/logout', { method: 'POST', token: previous.token }).catch(() => {});
    }
  }

  return {
    getState,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    currentSession: () => session,

    /** App 啟動時呼叫一次。 */
    async init(): Promise<void> {
      inviteToken = readInvite(window.location.search);
      try {
        await liff.init({ liffId });
        // 還沒登入 LINE 時先不清：接下來的 LINE 登入轉址要靠網址帶回邀請碼
        if (liff.isLoggedIn()) {
          window.history.replaceState(window.history.state, '', withoutInvite(window.location.href));
        }
        setState({ status: 'idle' });
      } catch (error) {
        fail(error);
      }
    },

    /** 進入需要登入的頁面時呼叫；重複呼叫沒有作用。 */
    begin: () => track(begin),

    /** API client 收到 401 時呼叫。 */
    async relogin(): Promise<Session | undefined> {
      try {
        return await login();
      } catch (error) {
        if (state.status !== 'select') fail(error);
        return undefined;
      }
    },

    /** 切換身分：一定顯示選擇清單。失敗時丟出錯誤，目前身分不受影響。 */
    switchIdentity: () =>
      track(async () => {
        await login(true);
      }),

    select: (option: IdentityOption) => track(() => select(option)),

    fail,
  };
}
