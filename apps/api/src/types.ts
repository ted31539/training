import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { EnvVars } from './env.ts';

/**
 * Workers Rate Limiting binding。只寫在 [env.staging]／[env.production]（階段 5），
 * 所以 `wrangler types` 不會產生；次數上限也設定在 binding（見 05-architecture.md〈B3〉〈速率限制〉）。
 */
export interface RateLimiters {
  /** 每 IP 每分鐘 300 次，所有 /api/*。 */
  RATE_LIMIT_IP?: RateLimit;
  /** 每 IP 每分鐘 20 次，/auth/*、/google/*。 */
  RATE_LIMIT_AUTH_IP?: RateLimit;
  /** 每個 session 每分鐘 120 次。 */
  RATE_LIMIT_SESSION?: RateLimit;
  /** 每個 LINE sub 每 60 秒 5 次，POST /auth/line。 */
  RATE_LIMIT_LINE_SUB?: RateLimit;
}

/** 目前身分。`coachId` 一律從這裡取，不接受 request 帶入。 */
export type Auth = { role: 'coach'; coachId: string } | { role: 'student'; coachId: string; studentId: string };

export interface AppContext {
  Bindings: Env & EnvVars & RateLimiters;
  Variables: {
    /** 這個請求的「現在時間」；後端與 SQL 一律用它，不呼叫 now()。 */
    now: Date;
    requestId: string;
    /** 以下三個只有通過 requireSession 的路由才有。 */
    db: NodePgDatabase;
    auth: Auth;
    session: { id: string; lineUserId: string };
  };
}
