/** 錯誤格式與錯誤碼見 04-api-spec.md〈B7. API〉〈錯誤碼〉。 */
import type { ContentfulStatusCode } from 'hono/utils/http-status';

const STATUS = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  SESSION_EXPIRED: 401,
  FORBIDDEN_ROLE: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const satisfies Record<string, ContentfulStatusCode>;

export type ErrorCode = keyof typeof STATUS;

export function errorBody(code: ErrorCode, message: string, details?: Record<string, unknown>) {
  return { error: { code, message, ...(details && { details }) } };
}

/** 預期內的錯誤：丟出後由 app.onError 轉成 B7 格式。`message` 會直接顯示給使用者。 */
export class AppError extends Error {
  readonly status: ContentfulStatusCode;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = STATUS[code];
  }
}

/** 設定錯誤或外部服務故障：回 500，訊息寫進日誌，所以不得含 token 或個資。 */
export class InternalError extends Error {}

/** Postgres 錯誤碼；Drizzle 會把 pg 的錯誤包在 `cause`。 */
export function pgErrorCode(error: unknown): string | undefined {
  for (let current = error; current instanceof Error; current = current.cause) {
    if ('code' in current && typeof current.code === 'string') return current.code;
  }
  return undefined;
}

/** deadlock、serialization failure：整個交易重做一次通常會成功。 */
export const isRetryable = (error: unknown) => ['40P01', '40001'].includes(pgErrorCode(error) ?? '');

/** 資料庫錯誤的全域對應，只是兜底（見 05-architecture.md〈B10. 錯誤處理與日誌〉）。 */
export function fromDbError(error: unknown): AppError | undefined {
  if (pgErrorCode(error) === '23503') return new AppError('NOT_FOUND', '找不到資料');
  if (pgErrorCode(error) === '23505' || isRetryable(error)) return new AppError('CONFLICT', '資料已被更新，請重新操作');
  return undefined;
}
