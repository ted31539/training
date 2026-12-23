# 03 資料模型

## B5. 資料模型
所有表有 `created_at`、`updated_at`；時間用 `timestamptz`（UTC），業務計算換算 `Asia/Taipei`；ID 用 UUID，同步相關的由前端產生 UUIDv7。

```mermaid
erDiagram
  line_users ||--o| coaches : "可以是"
  line_users ||--o{ students : "綁定"
  coaches ||--o{ students : ""
  coaches ||--o{ student_groups : ""
  student_groups ||--o{ group_members : ""
  students ||--o{ group_members : ""
  students ||--o{ plans : "個人方案"
  student_groups ||--o{ plans : "共用方案"
  students ||--o{ invites : ""
  coaches ||--o{ lessons : ""
  student_groups |o--o{ lessons : ""
  lessons ||--|{ bookings : ""
  students ||--o{ bookings : ""
  bookings ||--o| workout_logs : ""
  workout_logs ||--o{ log_exercises : ""
  log_exercises ||--o{ log_sets : ""
  exercises ||--o{ log_exercises : ""
  movement_patterns ||--o{ exercises : ""
  body_metrics ||--o{ body_measurements : ""
  students ||--o{ body_measurements : ""
  coaches ||--o| google_integrations : ""
```
| 表 | 欄位 | 約束／索引 |
|---|---|---|
| line_users | id, line_user_id（LINE 的 sub）, display_name, last_login_at（每次登入更新）, picture_url?（每次登入以 ID token 的 `picture` 更新）, last_identity_type?, last_identity_id? | UQ(line_user_id) |
| coaches | id, line_user_ref, name, status(`approved`／`revoked`), default_duration_min=60 | UQ(line_user_ref) |
| students | id, coach_id, name, private_note, available_times(text), status(`active`／`disabled`), line_user_ref?, bound_at? | UQ(coach_id, line_user_ref) WHERE 非 null |
| invites | id, coach_id, student_id, token_hash, expires_at, used_at?, revoked_at? | UQ(token_hash)；partial UQ(student_id) WHERE used_at、revoked_at 皆 null |
| student_groups | id, coach_id, name, default_charge_mode(`individual`／`shared`), archived_at? | |
| group_members | coach_id, group_id, student_id | PK(group_id, student_id)；idx(student_id) |
| plans | id, coach_id, student_id?, group_id?, total_sessions, price_twd(int)?, purchased_at, note? | CHECK(student_id、group_id 恰好一個)；歸屬不可改；idx(coach_id, student_id)、(coach_id, group_id) |
| lessons | id, coach_id, group_id?, starts_at, duration_min, charge_mode, shared_charge_override(bool?), version, gcal_status(`none`／`synced`／`failed`), gcal_error?, google_event_id? | CHECK(shared 時 group_id 非 null)；idx(coach_id, starts_at) |
| bookings | id, coach_id, lesson_id, student_id, status(`booked`／`completed`／`leave`／`cancelled`), leave_charge=false | UQ(lesson_id, student_id)；idx(coach_id, student_id)；CHECK(status≠leave → leave_charge=false) |
| workout_logs | booking_id(PK), coach_id, note, client_updated_at | 主鍵即保證「一個預約最多一份」；「刪除紀錄」＝清空備註並軟刪其下所有動作 |
| log_exercises | id, coach_id, booking_id, exercise_id, sort_order, deleted_at?, client_updated_at | FK exercise RESTRICT |
| log_sets | id, coach_id, log_exercise_id, sort_order, side(`both`／`left`／`right`), weight_kg(numeric)?, reps?, duration_sec?, distance_m?, deleted_at?, client_updated_at | |
| movement_patterns | id, coach_id, name, sort_order, archived_at? | |
| exercises | id, coach_id, pattern_id, name, aliases text[], search_text, record_type(`weight_reps`／`reps`／`duration`／`distance_duration`), is_unilateral, weight_step=2.5, archived_at?, client_updated_at | search_text ＝ 名稱＋別名經 NFKC 轉小寫 |
| body_metrics | id, coach_id, name, unit, sort_order, archived_at? | |
| body_measurements | id, coach_id, student_id, metric_id, measured_on, value(numeric) | UQ(student_id, metric_id, measured_on)（同一天同項目只留一筆，再存則覆蓋，見 `02-business-rules.md`〈A5.11 身體數據〉；此唯一索引也供依學員、項目、日期查詢） |
| google_integrations | coach_id(PK), refresh_token_enc, calendar_id(預設 primary), busy_calendar_ids text[], granted_scopes text[], status(`connected`／`revoked`) | 加密內容＝iv＋ciphertext（WebCrypto 已把 tag 接在 ciphertext 後） |
| oauth_states | nonce(PK), coach_id, code_verifier, expires_at, used_at? | |
| auth_sessions | id, token_hash, line_user_ref, role, coach_id, student_id?, expires_at, last_seen_at | UQ(token_hash)；CHECK：role=student 必有 student_id，role=coach 必無 |
| login_tickets | token_hash(PK), line_user_ref（ON DELETE CASCADE）, expires_at, used_at? | |

- `line_user_ref` 都是指向 `line_users.id` 的外鍵
- 所有子表的外鍵都是複合 `(coach_id, x_id)`，父表因此都要有 `UQ(coach_id, id)`；Google 事件 ID 預設由 lesson.id 轉 base32hex，實際 ID 存 `lessons.google_event_id`（見 B9）
- 不設 `processed_mutations` 表（2026-12-22 使用者決定）：sync 的 mutation 都依實體 id upsert 或軟刪，本身冪等（見 `05-architecture.md`〈B8. 斷線同步〉〈冪等〉）
- 雙邊動作 `side` 固定 `both`；學員端與圖表一律排除 `deleted_at` 非 null 的資料，以及所屬 log_exercise 已刪除的 log_sets
