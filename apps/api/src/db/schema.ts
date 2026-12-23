/**
 * Drizzle 資料表定義（見 03-data-model.md〈B5. 資料模型〉）。
 * 時間欄位都沒有資料庫預設值：由程式以 `c.var.now` 帶入，SQL 不呼叫 now()。
 */
import { sql } from 'drizzle-orm';
import { check, foreignKey, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const time = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = {
  createdAt: time('created_at').notNull(),
  updatedAt: time('updated_at').notNull(),
};

export const lineUsers = pgTable(
  'line_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** LINE 的 sub。 */
    lineUserId: text('line_user_id').notNull().unique(),
    displayName: text('display_name').notNull(),
    lastLoginAt: time('last_login_at').notNull(),
    pictureUrl: text('picture_url'),
    /** 上次選的身分；id 依 type 指向 coaches 或 students，所以沒有外鍵，使用前要重新核對。 */
    lastIdentityType: text('last_identity_type', { enum: ['coach', 'student'] }),
    lastIdentityId: uuid('last_identity_id'),
    ...timestamps,
  },
  (t) => [check('line_users_last_identity_type_check', sql`${t.lastIdentityType} IN ('coach', 'student')`)],
);

export const coaches = pgTable(
  'coaches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    lineUserRef: uuid('line_user_ref')
      .notNull()
      .unique()
      .references(() => lineUsers.id),
    name: text('name').notNull(),
    status: text('status', { enum: ['approved', 'revoked'] }).notNull(),
    defaultDurationMin: integer('default_duration_min').notNull().default(60),
    ...timestamps,
  },
  (t) => [check('coaches_status_check', sql`${t.status} IN ('approved', 'revoked')`)],
);

export const students = pgTable(
  'students',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id),
    name: text('name').notNull(),
    privateNote: text('private_note').notNull().default(''),
    availableTimes: text('available_times').notNull().default(''),
    status: text('status', { enum: ['active', 'disabled'] }).notNull(),
    lineUserRef: uuid('line_user_ref').references(() => lineUsers.id),
    boundAt: time('bound_at'),
    ...timestamps,
  },
  (t) => [
    // 子表以複合外鍵 (coach_id, student_id) 指向這裡
    unique('students_coach_id_id_unique').on(t.coachId, t.id),
    uniqueIndex('students_coach_id_line_user_ref_unique')
      .on(t.coachId, t.lineUserRef)
      .where(sql`${t.lineUserRef} IS NOT NULL`),
    check('students_status_check', sql`${t.status} IN ('active', 'disabled')`),
  ],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    lineUserRef: uuid('line_user_ref')
      .notNull()
      .references(() => lineUsers.id),
    role: text('role', { enum: ['coach', 'student'] }).notNull(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id),
    studentId: uuid('student_id'),
    expiresAt: time('expires_at').notNull(),
    lastSeenAt: time('last_seen_at').notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'auth_sessions_student_fk',
      columns: [t.coachId, t.studentId],
      foreignColumns: [students.coachId, students.id],
    }),
    check(
      'auth_sessions_role_check',
      sql`(${t.role} = 'coach' AND ${t.studentId} IS NULL) OR (${t.role} = 'student' AND ${t.studentId} IS NOT NULL)`,
    ),
  ],
);

export const loginTickets = pgTable('login_tickets', {
  tokenHash: text('token_hash').primaryKey(),
  lineUserRef: uuid('line_user_ref')
    .notNull()
    .references(() => lineUsers.id, { onDelete: 'cascade' }),
  expiresAt: time('expires_at').notNull(),
  usedAt: time('used_at'),
  ...timestamps,
});
