/** 呼叫 `/api` 的唯一入口（規則見 05-architecture.md〈B10. 錯誤處理與日誌〉）。 */
import type { Identity } from '@coach/shared';

export interface Session {
  token: string;
  /** 剛開啟 App、還沒向 `/me` 確認前不知道身分。 */
  identity?: Identity;
}

export interface ApiClientDeps {
  fetch: typeof fetch;
  currentSession(): Session | undefined;
  /** 以 LINE 重新登入；沒有直接取得 session 時回 undefined，畫面由登入流程處理。 */
  relogin(): Promise<Session | undefined>;
  /** 無法再自動登入，要顯示錯誤頁。 */
  onLoginFailed(error: ApiError): void;
  onServerBuild(buildId: string): void;
  /** 只有本地才帶 `X-Dev-Now`。 */
  sendDevNow: boolean;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** 重送結果相同的寫入才設；GET 不必設。 */
  idempotent?: boolean;
  /** 指定 token，不用目前的 session（切換身分後登出舊 session 用）。 */
  token?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type Request = <T>(path: string, options?: RequestOptions) => Promise<T>;

export function createApiClient(deps: ApiClientDeps): Request {
  void deps;
  return () => Promise.reject(new Error('未實作'));
}

/** 登入流程中顯示給使用者的錯誤文字。 */
export function loginErrorMessage(error: unknown): string {
  void error;
  return '未實作';
}
