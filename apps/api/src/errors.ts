/** 錯誤格式與錯誤碼見 04-api-spec.md〈B7. API〉〈錯誤碼〉。 */
export type ErrorCode = 'UNAUTHENTICATED' | 'NOT_FOUND' | 'INTERNAL';

export function errorBody(code: ErrorCode, message: string, details?: Record<string, unknown>) {
  return { error: { code, message, ...(details && { details }) } };
}

export function fromDbError(error: unknown): { status: number; code: string } | undefined {
  throw new Error('未實作', { cause: error });
}
