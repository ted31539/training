# 04 API 規格

> B6 為業務規則的實作，B7 為端點與錯誤碼。每個端點的 request／response 範例在實作該端點的階段補在〈端點範例〉，格式依 B7 的 Zod schema。

## B6. 業務規則的實作
- **狀態機**：`POST /coach/bookings/:id/status {from, to, leaveCharge?}`；以 `UPDATE ... WHERE id=? AND status=from` 原子更新；0 筆時：目前狀態已是 `to` → 200（重送安全），否則 409 `INVALID_TRANSITION`。允許轉換見 A5.2；撤銷時 `leave_charge` 重設 false
- **完成課程**：佇列清空後才呼叫 status；伺服器不改寫紀錄內容
- **狀態類回應**：status、成員異動、override 的回應附最新 `lesson.version`、`effectiveSharedCharge`、受影響堂數池的餘額（供完成後顯示剩餘堂數）
- **紀錄寫入與衝突**（線上與斷線共用）：紀錄類實體只由前端寫入；開頁不建立 workout_logs，伺服器在寫入第一個子實體時自動 upsert；以實體為單位，`client_updated_at` 較新者勝（相同時新寫入勝，伺服器以 `>=` 比較）；**時鐘上限**（2026-12-22 使用者決定，防止手機時鐘快了一直勝出）：伺服器先把 `client_updated_at` 限制在 `≤ c.var.now ＋ 容許值`，超過的一律改用 `c.var.now` 再比較與儲存；容許值為 5 分鐘（常數放 `packages/shared`，可調）；較舊 → 回 `ignored` 並附伺服器目前的實體，前端以它覆蓋本機並提示使用者「這筆修改已被較新的修改取代」；寫到已刪除的實體或父實體已刪 → `dropped`；逐筆結果的完整列舉見 `05-architecture.md`〈B8. 斷線同步〉〈逐筆結果〉
- **請假扣堂**：`PATCH /coach/bookings/:id {leaveCharge}` 只在 `leave` 且課堂為各扣時允許，否則 422 `RULE_VIOLATION`／`LEAVE_CHARGE_NOT_ALLOWED`；合扣課堂一律 false
- **扣堂計算**：`allocate(plans, items) → {perPlan, remaining, debt}`；plans 依 `purchased_at, id`，items 依 `lesson.starts_at, id`。個人池 items ＝ 各扣課堂中 completed 或（leave 且 leave_charge）的預約；學員組池 items ＝ 合扣課堂中 `effectiveSharedCharge` 為真的課堂。讀餘額時一次 SQL 撈 plans、items，在 TS 計算；階段 3 先在 Node 量計算耗時，階段 5 用一年份種子資料在測試環境 Worker 上看儀表板 CPU 時間，逼近 10ms 時改用 SQL window function 計算，或學員列表只顯示詳細頁才算的值
- **上一份紀錄**：本堂之前、預約未取消、且至少有一個未刪除動作的紀錄；「各動作最近一次數字」同樣排除已刪除資料與已取消預約；兩者都以本堂 `starts_at` 之前為準；「最近用過的動作」＝該學員最近 10 個不重複動作
- **合扣**：`effectiveSharedCharge = shared_charge_override ?? (有任一 completed)`；任何預約狀態變動、加入／移除學員、改扣法時，同一交易把 `shared_charge_override` 設為 null 並 `version+1`；設定 override 用 `PATCH /coach/lessons/:id {sharedChargeOverride, version}`，只在「有 leave 且無 booked」時允許，否則 422 `RULE_VIOLATION`／`OVERRIDE_NOT_ALLOWED`；`version` 不符 → 409 `STALE`
- **改扣法**：改成合扣須有 group_id（否則 422 `RULE_VIOLATION`／`GROUP_REQUIRED`）、全員是組員、學員組未封存；同一交易把該堂 `leave_charge` 全設 false
- **並發**：改動課堂成員、扣法、預約狀態的交易先 `SELECT … FOR UPDATE` 鎖 lesson 列並 `version+1`；**鎖的順序**：一律先鎖 lessons 列、再動 bookings（以 booking id 進來的端點，例如 `/status`、`DELETE /coach/bookings/:id`、`PATCH /coach/bookings/:id`，先 `SELECT l.* FROM lessons l JOIN bookings b ON … WHERE b.id=$1 FOR UPDATE OF l`），不可先 `UPDATE bookings` 再鎖 lesson，避免與移除成員形成相反順序而 deadlock；40P01／40001 由 error middleware 自動重試整個交易 1 次，仍失敗回 409 `CONFLICT`（見 `05-architecture.md`〈B10. 錯誤處理與日誌〉）；只有 `PATCH /coach/lessons/:id`（時間、扣法、override）要帶 `version`，不符 → 409 `STALE`；status 用 `from` 條件；唯一約束違反（23505）一律轉 409 `CONFLICT`（全域兜底；`/auth/line` 邀請綁定與 `/coach/sync` 自行攔截 23505／23503 轉成業務結果，見 `05-architecture.md`〈B4. 登入與授權〉〈多租戶〉）；邀請核銷用條件式 UPDATE；唯一約束兜底
- **建立的冪等**：`POST /coach/lessons`、`/bookings`、`/plans`、`/students` 由前端產生 id（UUIDv7），重送時同 id 已存在且同 `coach_id` → 回原資料，否則 404
- **封存學員組**：建立課堂、新增方案指定已封存的學員組 → 422 `RULE_VIOLATION`／`GROUP_ARCHIVED`
- **預約下一堂**：`GET /coach/lessons/:id/next-draft` 只回傳預設值與 warnings，不建立任何資料（台北時間 +7 天；依 A5.2 帶入學員；學員組已封存或含非組員時 `groupId=null`、各扣，附 `NEXT_DRAFT_INDIVIDUAL`；無學員 → 422 `RULE_VIOLATION`／`NO_STUDENTS`）；教練確認後以 `POST /coach/lessons` 建立，略過則什麼都不做
- **團課成員**：移除時：非 `booked` → 409 `INVALID_TRANSITION`；有任何紀錄（含已刪除）→ 422 `RULE_VIOLATION`／`HAS_LOG`；最後一位 → `LAST_BOOKING`；通過才硬刪 booking。合扣課堂加入非組員 → `NOT_GROUP_MEMBER`；停用學員加入 → `STUDENT_INACTIVE`（皆 422 `RULE_VIOLATION`）
- **重疊**：同一教練、`[starts_at, starts_at+duration)` 相交、且該課堂至少一筆未取消 → 回應附 `warnings:[{code:'OVERLAP'}]`；某項目變成「要扣」或改了上課時間，且同一堂數池有更晚、已要扣的項目 → `BACKFILL_SHIFT`；動作同名 → `DUPLICATE_NAME`
- **刪除與封存**：方案、身體數據硬刪；動作、身體數據項目 `DELETE` 為硬刪，若已被引用（含已軟刪的紀錄）→ 409 `IN_USE`，前端改呼叫 `/archive`；已使用的動作改 `record_type`／`is_unilateral` → 409 `IN_USE`；動作模式、學員組只有 `/archive`
- **學員停用**：回應附該學員未來 booked 堂數，前端提醒教練
- **立即失效**：同一交易刪除 `auth_sessions`：停用學員、解除綁定 → 刪該學員身分的 session；取消教練資格 → 只刪該教練身分的 session（其學員的不刪）
- **身體數據**（`02-business-rules.md`〈A5.11 身體數據〉）：`POST /coach/body-measurements` 以 `(student_id, metric_id, measured_on)` upsert，同一天同項目已有一筆時覆蓋其 `value`；空白的項目不送出
- **學員端資料範圍**：紀錄與圖表只計 `completed`（請假只顯示日期）；教練端計所有未取消的預約

## B7. API
所有路徑在 `/api` 下。錯誤格式 `{ error: { code, message, details? } }`，`message` 為可直接顯示的中文。每個回應帶 header `X-Build-Id`（伺服器 build id，前端用來偵測新版，見 `05-architecture.md`〈B8. 斷線同步〉〈新版本〉）。
- **欄位白名單**：每個端點的 request 以 `packages/shared` 的專用 Zod schema `.strict()` 定義（未知欄位 → 400）；PATCH schema 只列可改欄位：`coach_id`、`status`、`line_user_ref`、`bound_at`、`version`、`gcal_*` 等系統欄位，plans 的 `student_id`／`group_id`，bookings 的 `lesson_id`／`student_id`，一律不在 PATCH schema；狀態只能經 `/status` 端點改
- **大小上限**：全域 `bodyLimit` 256 KB；Zod 為每個字串設 `max`（姓名 50、備註 2000、別名 ≤ 10 個 × 50 字）、數值範圍、陣列長度（sync ≤ 50 筆、`exerciseIds` ≤ 10）；`/coach/lessons?from&to` 區間 ≤ 62 天

| 群組 | 端點 |
|---|---|
| Auth | `POST /auth/line`（只有一個可用身分或已記住身分時直接回 session，見 `05-architecture.md`〈B4. 登入與授權〉）、`POST /auth/select`、`POST /auth/logout`、`GET /me`（含 `lineSubHash`、`minClientBuild`） |
| 學員 | `GET/POST /coach/students`（列表附 remaining、debt）、`GET/PATCH /coach/students/:id`、`POST /coach/students/:id/disable`、`/enable`、`POST /coach/students/:id/invite`、`DELETE /coach/students/:id/binding` |
| 學員組 | `GET/POST /coach/groups`、`GET /coach/groups/:id`（名稱、預設扣法、組員與各自剩餘、封存狀態）、`PATCH /coach/groups/:id`、`PUT /coach/groups/:id/members`、`POST /coach/groups/:id/archive` |
| 方案 | `GET /coach/plans?studentId\|groupId`、`POST /coach/plans`、`PATCH/DELETE /coach/plans/:id`、`GET /coach/students/:id/balance`、`GET /coach/groups/:id/balance` |
| 課堂 | `GET /coach/lessons?from&to`、`POST /coach/lessons`、`GET/PATCH /coach/lessons/:id`、`GET /coach/lessons/:id/next-draft` |
| 預約 | `POST /coach/lessons/:id/bookings`、`DELETE /coach/bookings/:id`、`POST /coach/bookings/:id/status`、`PATCH /coach/bookings/:id` |
| 紀錄 | `GET /coach/bookings/:id/log`（含本堂紀錄、上一份紀錄、各動作最近一次數字）、`GET /coach/lessons/:id/logs`（團課整堂）、`GET /coach/students/:id/logs`、`POST /coach/sync` |
| 動作庫 | `GET /coach/library`（模式、動作、身體數據項目）；patterns、exercises、body-metrics 各有 `POST`、`PATCH`、`DELETE`、`/archive`（動作模式無 DELETE） |
| 圖表、身體數據 | `GET /coach/students/:id/progress?exerciseIds=`、`GET /coach/students/:id/body`、`POST/PATCH/DELETE /coach/body-measurements` |
| 設定、統計 | `GET/PATCH /coach/settings`、`GET /coach/stats?period=2026-12` |
| Google〔草案，階段 8 確認〕 | `GET /coach/google/calendars`（設定頁勾選用；勾選結果以 `PATCH /coach/settings {busyCalendarIds}` 儲存）、`GET /coach/google/busy?date=`（選時間頁灰條）、`POST /coach/google/connect`（建立 `oauth_states`，回傳 `/google/start?state=<nonce>` 網址，前端以 `openWindow` 開啟）、`GET /google/start?state=`（不需 session，只驗證 `oauth_states` 未過期未使用，再轉到 Google）、`GET /google/callback`、`DELETE /coach/google`、`POST /coach/lessons/:id/gcal-sync` |
| 學員端 | `GET /student/summary`（個人與共用的剩餘、欠堂，下一堂；共用＝目前所屬的所有學員組，含已封存）、`GET /student/logs`、`GET /student/logs/:bookingId`、`GET /student/exercises`（只回傳該學員已完成紀錄中出現過的動作）、`GET /student/progress?exerciseIds=`、`GET /student/body` |

### 錯誤碼

| HTTP | code |
|---|---|
| 400 | `VALIDATION_ERROR`（details 放 Zod 欄位錯誤） |
| 401 | `UNAUTHENTICATED`、`SESSION_EXPIRED` |
| 403 | `FORBIDDEN_ROLE`、`COACH_NOT_APPROVED`、`STUDENT_DISABLED` |
| 404 | `NOT_FOUND`（跨租戶也回這個） |
| 409 | `INVALID_TRANSITION`、`STALE`、`CONFLICT`、`IN_USE` |
| 413 | `PAYLOAD_TOO_LARGE`（超過 `bodyLimit`） |
| 429 | `RATE_LIMITED` |
| 422 | `RULE_VIOLATION`（`details.rule`：`LAST_BOOKING`、`HAS_LOG`、`NOT_GROUP_MEMBER`、`GROUP_ARCHIVED`、`STUDENT_INACTIVE`、`OVERRIDE_NOT_ALLOWED`、`NO_STUDENTS`、`LEAVE_CHARGE_NOT_ALLOWED`、`GROUP_REQUIRED`） |
| warnings（200 回應附帶） | `OVERLAP`、`BACKFILL_SHIFT`、`DUPLICATE_NAME`、`NEXT_DRAFT_INDIVIDUAL` |
| 502 | `GOOGLE_SYNC_FAILED`（只用於 connect、gcal-sync） |
| 500 | `INTERNAL`（附 requestId） |
| `inviteResult`（不是 HTTP 錯誤，放在 `/auth/line` 的 200 回應） | `bound`、`already_bound`、`INVITE_INVALID`（不存在或格式錯）、`INVITE_EXPIRED`、`INVITE_USED`、`INVITE_REVOKED`、`INVITE_STUDENT_DISABLED`（學員已停用；停用時撤銷的邀請也回這個）、`STUDENT_BOUND_TO_OTHER`（此學員已由其他 LINE 綁定）、`LINE_ALREADY_BOUND`（此 LINE 已綁定同教練其他學員） |
| `syncResult`（不是 HTTP 錯誤，放在 `POST /coach/sync` 200 回應的每一筆） | `applied`、`ignored`（附伺服器目前的實體）、`dropped`、`rejected`（附 `code`：`VALIDATION_ERROR`、`NOT_FOUND`、`CONFLICT`、`MUTATION_VERSION_UNSUPPORTED`）；定義見 `05-architecture.md`〈B8. 斷線同步〉〈逐筆結果〉 |

- 401 的分法（2026-12-23 使用者決定）：
  - `UNAUTHENTICATED`：沒帶 token、token 或 login ticket 簽章不符、login ticket 已用過或過期、LINE ID token 驗證失敗
  - `SESSION_EXPIRED`：session token 簽章正確，但 session 已過期、已登出或撤銷，或其身分已失效（教練取消資格、學員停用、解除綁定或改綁）
- `POST /auth/logout` 成功回 204，沒有內容
- `BLOCKED_LINE_SUBS` 命中與開發登入被拒（`AUTH_MODE` 不是 `dev`、Host 不符）一律回 401 `UNAUTHENTICATED`；非 local 環境誤設 `AUTH_MODE=dev` 時，所有 `/api/*` 先回 500 `INTERNAL`；前端對 `/auth/*` 的 401 不自動重新登入（見 `05-architecture.md`〈B10. 錯誤處理與日誌〉）
- `MUTATION_VERSION_UNSUPPORTED`（2026-12-22 新增，只用於 `syncResult` 的 `rejected`）：mutation 的 `v` 比伺服器支援的前一版更舊；前端保留該筆、不自動捨棄（見 `05-architecture.md`〈B8. 斷線同步〉〈版本〉）
- 40P01／40001（deadlock、serialization failure）伺服器自動重試 1 次，仍失敗回 409 `CONFLICT`，不另設錯誤碼

progress 回傳：
```json
[{ "exerciseId": "…", "side": "both", "points": [{ "bookingId": "…", "startsAt": "2026-12-20T02:00:00Z", "maxWeightKg": 82.5, "e1rm": 96.3 }] }]
```

## 端點範例
（各階段實作端點時補上；每個端點一個小節：request JSON、成功 response JSON、主要錯誤碼。）

### `GET /api/healthz`（階段 0）
不需 session。所有 `/api/*` 回應（含錯誤）都帶 header `X-Build-Id`（本地為 `dev`）。

成功 200（`APP_ENV=local`；其他環境只回 `{ "ok": true }`）：
```json
{ "ok": true, "authMode": "dev", "varsProfile": "dev" }
```

`?db=1` 並帶 header `X-Health-Token`（等於 Worker secret `HEALTH_TOKEN`）時另查一次資料庫，回應多 `"db": true`。

主要錯誤碼：`UNAUTHENTICATED`（401，`db=1` 但 token 缺少或不符）、`INTERNAL`（500，資料庫連不上，或非 local 環境設了 `AUTH_MODE=dev`；後者所有 `/api/*` 都拒絕）。

### `POST /api/auth/line`（階段 1）
不需 session。各分支的判斷見 `05-architecture.md`〈B4. 登入與授權〉。

Request（`forceSelect` 可省略；切換身分時帶 `true`）：
```json
{ "idToken": "<LINE ID token>", "forceSelect": true }
```
開發登入（只限本地）以 `devUser` 取代 `idToken`，`picture` 可省略：
```json
{ "devUser": { "sub": "seed-coach-a", "name": "教練 A", "picture": "/e2e-assets/avatar.png" } }
```

成功 200，直接取得 session（只有一個可用身分，或記住的身分仍可用）：
```json
{
  "sessionToken": "…",
  "role": "student",
  "identity": { "type": "student", "studentId": "0193e5a0-0000-7000-8000-000000000002", "coachName": "教練 A" }
}
```
教練身分的 `identity` 為 `{ "type": "coach", "coachId": "…" }`。

成功 200，需要選身分（`lastIdentity` 為記住且仍可用的身分，沒有時為 `null`；`loginTicket` 2 分鐘內有效、只能用一次）：
```json
{
  "identities": [
    { "type": "coach", "coachId": "0193e5a0-0000-7000-8000-000000000001" },
    { "type": "student", "studentId": "0193e5a0-0000-7000-8000-000000000002", "coachName": "教練 A" }
  ],
  "lastIdentity": null,
  "loginTicket": "…"
}
```

成功 200，沒有可用身分（未核准；有被停用的學員身分）：
```json
{ "identities": [], "lastIdentity": null, "lineUserId": "U…" }
```
```json
{ "identities": [], "lastIdentity": null, "blocked": "student_disabled" }
```

主要錯誤碼：`VALIDATION_ERROR`（400）、`UNAUTHENTICATED`（401，ID token 驗證失敗、開發登入被拒、`BLOCKED_LINE_SUBS` 命中）、`RATE_LIMITED`（429）、`INTERNAL`（500，LINE 沒有回應或故障）。

### `POST /api/auth/select`（階段 1）
不需 session，憑 `loginTicket`。`identity` 只帶 `type` 與 id，不含 `coachName`。

Request：
```json
{ "loginTicket": "…", "identity": { "type": "coach", "coachId": "0193e5a0-0000-7000-8000-000000000001" } }
```

成功 200：
```json
{ "sessionToken": "…", "role": "coach" }
```

主要錯誤碼：`VALIDATION_ERROR`（400）、`UNAUTHENTICATED`（401，ticket 簽章不符、用過或過期）、`FORBIDDEN_ROLE`（403，不是這個 LINE 帳號目前可用的身分；ticket 仍視為已用過）、`RATE_LIMITED`（429）。

### `POST /api/auth/logout`（階段 1）
需 session（`Authorization: Bearer <sessionToken>`），沒有 request 內容。只登出這一個 session。

成功 204，沒有內容。

主要錯誤碼：`UNAUTHENTICATED`（401）、`SESSION_EXPIRED`（401）、`RATE_LIMITED`（429）。

### `GET /api/me`（階段 1）
需 session。

成功 200，教練身分：
```json
{
  "role": "coach",
  "identity": { "type": "coach", "coachId": "0193e5a0-0000-7000-8000-000000000001" },
  "lineSubHash": "<LINE sub 的 SHA-256，小寫 hex>",
  "lineUserId": "U…",
  "minClientBuild": null
}
```
學員身分的 `identity` 為 `{ "type": "student", "studentId": "…" }`，且沒有 `lineUserId`。`minClientBuild` 有設定時為 `"YYYYMMDDHHmmss"`。

主要錯誤碼：`UNAUTHENTICATED`（401）、`SESSION_EXPIRED`（401，含身分已失效）、`RATE_LIMITED`（429）。
