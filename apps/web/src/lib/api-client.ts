/** 呼叫 `/api` 的唯一入口（規則見 05-architecture.md〈B10. 錯誤處理與日誌〉）。 */
import type { Identity } from '@coach/shared';
import { isSameIdentity } from './identity.ts';

export interface Session {
  token: string;
  /** 剛開啟 App、還沒向 `/me` 確認前不知道身分。 */
  identity?: Identity;
}

export interface ApiClientDeps {
  fetch: typeof fetch;
  currentSession(): Session | undefined;
  /** 使用者正在選身分時不可自動重新登入，否則清單會被蓋掉。 */
  canRelogin(): boolean;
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

export type ApiRequest = <T>(path: string, options?: RequestOptions) => Promise<T>;

export function createApiClient(deps: ApiClientDeps): ApiRequest {
  const { fetch, currentSession, canRelogin, relogin, onLoginFailed, onServerBuild, sendDevNow } = deps;
  /** 進行中的重新登入；同時收到 401 的請求共用同一次。 */
  let renewal: Promise<Session | undefined> | undefined;
  /** 每個 App 生命週期最多自動重新登入 1 次。 */
  let renewalUsed = false;

  async function send(path: string, { method = 'GET', body, idempotent }: RequestOptions, token?: string) {
    const attempt = async () => {
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (body !== undefined) headers.set('Content-Type', 'application/json');
      if (sendDevNow) headers.set('X-Dev-Now', new Date().toISOString());
      const response = await fetch(`/api${path}`, { method, headers, body: JSON.stringify(body) });
      const serverBuild = response.headers.get('X-Build-Id');
      if (serverBuild) onServerBuild(serverBuild);
      return response;
    };
    const response = await attempt();
    // 資料庫剛從休眠醒來時可能出現一次性錯誤；非冪等的寫入可能已經成功，不能重送
    return response.status >= 500 && (method === 'GET' || idempotent) ? attempt() : response;
  }

  /** 舊 session 收到 401 後，可以用來重送的 session；沒有就回 undefined。 */
  async function renew(expired: Session, error: ApiError): Promise<Session | undefined> {
    let next = currentSession();
    if (next?.token === expired.token) {
      if (!canRelogin()) return undefined;
      if (!renewal) {
        if (renewalUsed) {
          onLoginFailed(error);
          return undefined;
        }
        renewalUsed = true;
        renewal = relogin().finally(() => (renewal = undefined));
      }
      next = await renewal;
    }
    // 身分已經不同時不可重送：這個請求是以原本的身分發出的
    const sameIdentity = !expired.identity || isSameIdentity(expired.identity, next?.identity);
    return sameIdentity ? next : undefined;
  }

  return async <T>(path: string, options: RequestOptions = {}) => {
    const session = currentSession();
    const response = await send(path, options, options.token ?? session?.token);
    if (response.ok) return readBody<T>(response);

    const error = await toApiError(response);
    // `/auth/*` 的 401 代表 LINE 登入本身被拒，重新登入只會無限迴圈
    if (error.status !== 401 || path.startsWith('/auth/') || !session) throw error;
    const renewed = await renew(session, error);
    if (!renewed) throw error;

    const retried = await send(path, options, renewed.token);
    if (retried.ok) return readBody<T>(retried);
    const retryError = await toApiError(retried);
    if (retryError.status === 401 && canRelogin()) onLoginFailed(retryError);
    throw retryError;
  };
}

const readBody = async <T>(response: Response) => (response.status === 204 ? undefined : await response.json()) as T;

async function toApiError(response: Response): Promise<ApiError> {
  // 平台自己的錯誤頁不是 JSON
  const body = (await response.json().catch(() => null)) as { error?: Partial<ApiError> } | null;
  const { code = 'INTERNAL', message = '發生錯誤', details } = body?.error ?? {};
  return new ApiError(response.status, code, message, details);
}

/** 顯示給使用者的錯誤文字（見 05-architecture.md〈B10. 錯誤處理與日誌〉）。 */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return '無法連線，請稍後再試';
  const requestId = error.details?.requestId;
  return requestId ? `發生錯誤（代碼 ${requestId}）` : error.message;
}

/** 登入流程中的錯誤文字：沒有代碼可查的失敗一律用同一句。 */
export const loginErrorMessage = (error: unknown): string =>
  !(error instanceof ApiError) || error.status === 401 ? '無法登入，請稍後再開啟' : errorMessage(error);
