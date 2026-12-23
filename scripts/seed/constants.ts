/** e2e 的固定起始時間，fixture 與 seed 共用。 */
export const E2E_NOW = '2026-12-15T02:00:00Z';

/** 種子帳號的 LINE sub（虛構）；開發登入的 `devUser.sub` 填這些值。 */
export const SEED_SUBS = {
  coachA: 'seed-coach-a',
  coachB: 'seed-coach-b',
  unapproved: 'seed-unapproved',
  /** 同時是教練與教練 A 的學員。 */
  coachAndStudent: 'seed-coach-and-student',
  boundStudent: 'seed-bound-student',
  disabledStudent: 'seed-disabled-student',
} as const;
