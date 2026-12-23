/** 環境判斷（見 05-architecture.md〈B3〉〈環境〉、〈B4〉）。 */
import type { AuthMode } from '@coach/shared';

export interface EnvVars {
  APP_ENV?: string;
  AUTH_MODE?: string;
  VARS_PROFILE?: string;
  HEALTH_TOKEN?: string;
  LINE_API_BASE?: string;
  SESSION_TTL_DAYS?: string;
  /** LINE sub 的 SHA-256（小寫 hex），以逗號分隔；平時空。 */
  BLOCKED_LINE_SUBS?: string;
  MIN_CLIENT_BUILD?: string;
}

/** 只有剛好等於 `local` 才算本地；缺少或打錯一律當正式環境。 */
export function isLocal(env: EnvVars): boolean {
  return env.APP_ENV === 'local';
}

/** `X-Dev-Now` 與 `*_BASE` 覆寫的條件：本地，且不是 tunnel（公開網址）。 */
export function allowsDevOverrides(env: EnvVars): boolean {
  return isLocal(env) && env.VARS_PROFILE !== 'tunnel';
}

/** 未設定或不認得的值一律是 `line`。 */
export function authMode(env: EnvVars): AuthMode {
  return env.AUTH_MODE === 'dev' ? 'dev' : 'line';
}

/** `AUTH_MODE=dev` 出現在非本地環境代表設定錯誤。 */
export function isMisconfigured(env: EnvVars): boolean {
  return authMode(env) === 'dev' && !isLocal(env);
}

/** 開發登入的條件：本地、dev 模式，且請求的 hostname 是本機（不比對埠號）。 */
export function isDevAuthAllowed(env: EnvVars, requestUrl: string): boolean {
  const { hostname } = new URL(requestUrl);
  return isLocal(env) && authMode(env) === 'dev' && (hostname === 'localhost' || hostname === '127.0.0.1');
}
