/** `/auth/*` 與 `/me` 的 request、response（見 04-api-spec.md〈B7. API〉、05-architecture.md〈B4. 登入與授權〉）。 */
import { z } from 'zod';

export type Role = 'coach' | 'student';

/** 選身分時送的內容；不含顯示用的 coachName。 */
export const identitySchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('coach'), coachId: z.uuid() }),
  z.strictObject({ type: z.literal('student'), studentId: z.uuid() }),
]);
export type Identity = z.infer<typeof identitySchema>;

export const authLineSchema = z.strictObject({
  idToken: z.string().min(1).max(4096),
  /** 階段 2 才核銷；目前只驗格式。 */
  inviteToken: z.string().min(1).max(200).optional(),
  forceSelect: z.boolean().optional(),
});

export const authSelectSchema = z.strictObject({
  loginTicket: z.string().min(1).max(200),
  identity: identitySchema,
});

/** 登入清單裡的一個身分。 */
export type IdentityOption =
  | { type: 'coach'; coachId: string }
  | { type: 'student'; studentId: string; coachName: string };

/** `POST /auth/line`：直接取得 session，或回傳選擇清單。 */
export type AuthLineResponse =
  | { sessionToken: string; role: Role; identity: IdentityOption }
  | {
      identities: IdentityOption[];
      lastIdentity: IdentityOption | null;
      /** 有可用身分才有。 */
      loginTicket?: string;
      /** 沒有可用身分，但有被停用的學員身分。 */
      blocked?: 'student_disabled';
      /** 沒有可用身分且不是 blocked 時，供畫面顯示識別碼。 */
      lineUserId?: string;
    };

export interface AuthSelectResponse {
  sessionToken: string;
  role: Role;
}

export interface MeResponse {
  role: Role;
  identity: Identity;
  /** LINE sub 的 SHA-256，小寫 hex。 */
  lineSubHash: string;
  /** 只有教練身分才有。 */
  lineUserId?: string;
  /** 最低支援的前端建置時間；null 代表不限制。 */
  minClientBuild: string | null;
}
