# 07 測試計畫

## A7. 驗收條件（原規格範例）
```
C6  Given 方案 10 堂已用 9 堂       When 標記完成          Then 個人剩 0、欠 0
C4  Given 欠 2 堂                   When 新增 1 堂方案     Then 剩 0、欠 1
C6  Given 已完成的預約              When 撤銷              Then 回到已預約，剩餘 +1
C15 Given 學員組合扣，共用方案剩 5   When 小明完成、小華請假（保留預設）
    Then 共用方案剩 4；兩人個人方案不變；小明有紀錄、小華沒有
C15 Given 同一堂改成各扣            When 兩人都完成        Then 各扣個人方案 1 堂，共用不變
C8  Given 上次高背槓深蹲 80kg×5 ×3  When 複製上一次，第 1 組按「+」，刪除第 3 組
    Then 本堂紀錄為 82.5kg×5、80kg×5 兩組
C7  Given 紀錄頁已開啟且斷線        When 新增 3 組
    Then 立即顯示、標「待同步 3 筆」；恢復後自動上傳，無重複
隔離 Given 教練 A                   When 查看教練 B 的學員  Then 找不到
隔離 Given 學員                     When 使用教練功能      Then 被拒絕
```

## 各 Must 驗收條件
每個 A3 Must 至少一條；「代號」是測試追蹤用的編號（需求編號＋流水號，新增的列接在同一需求的最後一號，不重新編號），對應的測試標題必須以代號開頭（例：`test('C1-3 同時是教練與學員，第二次自動進入學員身分', …)`），`pnpm check:acceptance <N>` 會列出階段 ≤ N 但找不到這種標題的代號；「測試檔」為預定路徑（`apps/api/test/` 為 Vitest 整合測試、`packages/shared/rules/*.test.ts` 為單元測試、`e2e/` 為 Playwright），「階段」為最早可執行的階段。A7 原有的範例同樣要實作，測試檔標在最後一張表。

| # | 代號 | Given | When | Then | 測試檔 | 階段 |
|---|---|---|---|---|---|---|
| C1 | `C1-1` | 已核准教練的 LINE 帳號 | 開啟 App 登入 | 進入教練端首頁分頁，之後再開自動進入 | `apps/api/test/auth.db.test.ts`、`e2e/login.spec.ts` | 1 |
| C1 | `C1-2` | 未核准的 LINE 帳號、沒帶邀請碼 | 登入 | 顯示未核准畫面與 LINE 識別碼，可複製 | `e2e/login.spec.ts` | 1 |
| C1 | `C1-3` | 同時是教練與某教練學員的帳號 | 登入、選「學員」，再重開 | 第二次自動進入學員身分；從「我的」切換身分時一定顯示清單 | `apps/api/test/auth-select.db.test.ts`、`e2e/login.spec.ts` | 1 |
| C2 | `C2-1` | 教練 A 有學員小明 | 新增學員小華、改小明的姓名、停用小明 | 列表有小華；小明顯示新姓名與停用灰色 | `apps/api/test/students.test.ts`、`e2e/students.spec.ts` | 2 |
| C2 | `C2-2` | 小明下週有 2 堂已預約 | 停用小明 | 提示「未來已排 2 堂」，課堂保留 | `apps/api/test/students.test.ts` | 3 |
| C2 | `C2-3` | 小明已綁定、LINE 有大頭貼；小華未綁定 | 開學員列表與小明詳細 | 小明顯示大頭貼，小華顯示「華」；大頭貼載入失敗時改顯示姓名第一個字 | `e2e/students.spec.ts` | 2 |
| C2 | `C2-4` | 小明的備註「喜歡早上練」、可預約時間「週二晚上」 | 學員小明登入看任何頁面 | 學員端畫面與 API 回應都找不到這兩段文字 | `apps/api/test/student-scope.test.ts` | 2（只驗 `/me`、`/auth/*`）、7（全部 `/student/*`） |
| C3 | `C3-1` | 未綁定的小華 | 教練產生邀請並傳送 | 取得 7 天有效的連結；重新產生後舊連結失效 | `apps/api/test/invites.test.ts` | 2 |
| S1 | `S1-1` | 有效邀請連結 | 小華用自己的 LINE 開啟 | 綁定成功並進入學員端；連結再用一次顯示「已使用」 | `apps/api/test/invites.test.ts`、`e2e/bind.spec.ts` | 2 |
| S1 | `S1-2` | 已過期、已重新產生、此 LINE 已綁同教練其他學員、學員已停用、連結無效 | 開啟連結 | 各自顯示對應原因；已有其他身分者先看到原因再進入原身分 | `e2e/bind.spec.ts` | 2 |
| C4 | `C4-1` | 小明沒有方案 | 新增 10 堂方案，再改成 12 堂，再刪除 | 剩餘依序為 10、12、0；欠堂依扣堂重算 | `packages/shared/rules/allocate.test.ts`、`apps/api/test/plans.test.ts` | 3 |
| C5 | `C5-1` | 教練設定預設時長 60 分鐘 | 新增小明週二 19:00 的課，再改成 19:30、90 分鐘 | 課表週二出現該堂、時間與時長已更新；與另一堂重疊時只提醒 | `apps/api/test/lessons.test.ts`、`e2e/schedule.spec.ts` | 3 |
| C5 | `C5-2` | 小明今天的課已完成 | 取得預約下一堂的預設值 | 預設下週同一時間與時長，不建立任何資料 | `apps/api/test/next-draft.test.ts` | 3 |
| C5 | `C5-3` | 紀錄頁完成課程後 | 預約下一堂，按「略過」 | 不建立任何資料；按「建立」則課表出現下週該堂 | `e2e/after-class.spec.ts` | 4 |
| C6 | `C6-1` | 已預約的一堂 | 標記請假（不扣），再撤銷，再標記取消 | 狀態依序為請假、已預約、已取消；三次都不扣堂 | `packages/shared/rules/booking-status.test.ts`、`apps/api/test/booking-status.test.ts` | 3 |
| C12 | `C12-1` | 預設時長 60 分鐘 | 設定改為 75 分鐘後新增課堂 | 新課堂時長為 75 分鐘；已存在的課堂不變 | `apps/api/test/settings.test.ts`、`e2e/settings.spec.ts` | 3 |
| C15 | `C15-1` | 學員組「小明＋小華」預設合扣、共用方案 20 堂 | 建立團課，兩人都完成 | 共用方案剩 19；兩人個人方案不變 | `packages/shared/rules/allocate.test.ts`、`apps/api/test/group-lessons.test.ts` | 3 |
| C15 | `C15-2` | 團課紀錄頁 | 新增動作、切換到小華 | 小華也有該動作，數字帶入小華自己的上次紀錄 | `e2e/group-record.spec.ts` | 4 |
| C7 | `C7-1` | 小明本堂紀錄頁 | 新增高背槓深蹲 80kg×5 兩組、加備註 | 重新開啟紀錄頁仍是這兩組與備註 | `apps/api/test/sync.test.ts`、`e2e/record.spec.ts` | 4 |
| C7 | `C7-2` | 紀錄頁已開啟且斷線 | 新增 3 組 | 立即顯示、標「待同步 3 筆」、完成課程停用；恢復後自動上傳且無重複 | `e2e/offline.spec.ts`（`built`） | 6 |
| C8 | `C8-1` | 小明上次高背槓深蹲 80kg×5 | 本堂點「蹲」 | 預設帶入高背槓深蹲，旁邊灰字顯示上次「80×5」；點數字可用數字鍵盤輸入 85 | `e2e/record.spec.ts` | 4 |
| C10 | `C10-1` | 預設動作模式蹲、髖鉸鏈、推、拉 | 「蹲」改名為「膝主導」、新增動作「高腳杯深蹲」、新增身體數據項目「腰圍 cm」 | 動作庫與過去紀錄都顯示「膝主導」；新動作可在紀錄頁搜尋到；新項目出現在記錄身體數據 | `apps/api/test/library.test.ts`、`e2e/library.spec.ts` | 4（身體數據項目在 7） |
| C9 | `C9-1` | 小明三堂高背槓深蹲最大重量 70、75、80kg | 開學員詳細「圖表」選此動作並加入硬舉比較 | 折線三點 70、75、80，另一條為硬舉 | `packages/shared/rules/progress.test.ts`、`e2e/progress.spec.ts` | 7 |
| C11 | `C11-1` | 小明體重項目 | 12/1 記 70kg、12/15 記 69kg | 身體分頁最新 69kg、一個月變化 -1kg，圖表兩點 | `apps/api/test/body.test.ts`、`e2e/body.spec.ts` | 7 |
| S2 | `S2-1` | 小明有一堂完成、一堂請假、一堂取消 | 學員小明看紀錄 | 只列完成（含所有組與備註）與請假（只顯示日期與「請假」）；看不到取消的那堂與同堂其他學員 | `apps/api/test/student-scope.test.ts`、`e2e/student.spec.ts` | 7 |
| S3 | `S3-1` | 小明有動作紀錄與身體數據 | 學員小明開「圖表趨勢」 | 看到自己的最大重量、三個月變化、折線圖與身體數據；看不到其他學員 | `e2e/student.spec.ts` | 7 |

必測流程（P2〈端對端測試〉）最早可執行階段：

| 流程 | 階段 |
|---|---|
| 登入、權限 | 1 |
| 學員端邀請綁定、學員與邀請 | 2 |
| 課表、方案、學員組、設定（課程時長） | 3 |
| 課後流程、團課、動作庫 | 4 |
| 斷線 | 6 |
| 身體數據、學員端紀錄／圖表趨勢／我的 | 7 |
| Google | 8 |

手動驗收（使用者確認，記錄在 `06-tasks.md`）：LINE 內 IndexedDB 可用與 ID token 過期復原（階段 1）；桌機 localhost 實際 Google 授權（階段 8）；真機 Google 授權（測試環境部署後）。

A7 原有範例的代號與測試檔（代號接在上表同一需求編號之後；隔離沒有需求編號，用 `ISO`）：

| 代號 | A7 範例 | 測試檔 | 階段 |
|---|---|---|---|
| `C6-2` | 方案 10 堂已用 9 堂，標記完成 → 個人剩 0、欠 0 | `packages/shared/rules/allocate.test.ts` | 3 |
| `C4-2` | 欠 2 堂，新增 1 堂方案 → 剩 0、欠 1 | `packages/shared/rules/allocate.test.ts` | 3 |
| `C6-3` | 已完成的預約撤銷 → 回到已預約，剩餘 +1 | `packages/shared/rules/allocate.test.ts` | 3 |
| `C15-3` | 合扣、共用方案剩 5，小明完成、小華請假（保留預設）→ 共用剩 4；個人方案不變；小明有紀錄、小華沒有 | `packages/shared/rules/allocate.test.ts` | 3 |
| `C15-4` | 同一堂改成各扣，兩人都完成 → 各扣個人方案 1 堂，共用不變 | `packages/shared/rules/allocate.test.ts` | 3 |
| `C8-2` | 上次 80kg×5 ×3，複製上一次、第 1 組按「+」、刪除第 3 組 → 82.5kg×5、80kg×5 兩組 | `e2e/record.spec.ts` | 4 |
| `C7-3` | 斷線時新增 3 組 → 立即顯示、「待同步 3 筆」；恢復後自動上傳，無重複 | `e2e/offline.spec.ts` | 6 |
| `ISO-1` | 教練 A 查看教練 B 的學員 → 找不到 | `apps/api/test/tenancy.db.test.ts`（每加一種資源補一條） | 1 起 |
| `ISO-2` | 學員使用教練功能 → 被拒絕 | `apps/api/test/tenancy.db.test.ts` | 1 起 |

## P2. 測試要求
- 扣堂（A5.4）單元測試：多方案、欠堂、撤銷、請假扣／不扣、刪除方案、各扣／合扣、合扣部分請假（不同操作順序結果相同）、仍有已預約時、改扣法、override 的允許與重設、補登順延
- 學員端資料範圍（Vitest 整合測試）：每個 `/student/*` 回應中不得出現私人備註、可預約時間、學員組名稱、`avatarUrl`、`lineUserId`，也不得出現同堂其他學員的 id 或姓名（以種子資料的特殊字串在整份回應中搜尋，必須找不到；學員身分的 `GET /me`、`POST /auth/line`、`POST /auth/select` 回應也納入，不得出現 `lineUserId`、學員組名稱）；階段 1～2 只測 `/me`、`/auth/*` 的學員身分回應，各學員端端點在其實作階段（階段 7）加入
- 身分選擇：用 A 的 ticket 選 B 教練身分、選他人學員身分，都回 403；`/auth/line` 直接回 session：只有一個身分、已記住身分 → 回 `sessionToken`；記住的身分已失效（學員停用、教練取消資格）→ 剩一個可用身分時直接回該身分的 `sessionToken`，剩多個時回選擇清單，沒有時回對應畫面；帶 `forceSelect:true` → 一律回選擇清單
- 欄位白名單：PATCH 夾帶受保護欄位 → 400；sync 改父鍵 → `dropped`；超過大小上限 → 400／413
- 測試後門：`APP_ENV` 為 `production`／`staging`／缺少時，`devUser` 一律拒絕、`X-Dev-Now` 一律忽略
- 學員之間：`GET /student/logs/:bookingId` 取同教練另一位學員的、已取消的、`booked` 狀態的預約，都回 404；學員端回應不含 `price_twd`
- 多租戶：每個資源至少一條「跨教練存取回 404」，含 upsert 他人 id；角色：學員 session 呼叫教練端 API 回 403
- 同步：重送、亂序、刪除後更新、較舊寫入回 `ignored` 附伺服器資料、逐筆結果四種（`applied`／`ignored`／`dropped`／`rejected`）、單筆格式錯誤不影響同批其他筆、需網路操作前須清空佇列；時鐘偏差：`client_updated_at` 比伺服器時間快 1 小時的寫入被限制為伺服器時間，之後正常時鐘的較新寫入仍能勝出；`reorder` 以各 log_exercise 為單位比較；`deleteLog` 清空備註並軟刪全部動作；前一版 `v` 的 mutation 被接受、更舊的回 `rejected`（`MUTATION_VERSION_UNSUPPORTED`）
- 並發：同時移除最後兩位學員只成功一個；同一堂同時做「預約狀態變更」與「移除成員」不會 deadlock（兩者都先鎖 lesson）；模擬 40P01 時伺服器重試 1 次
- 邀請：過期、已用、重新產生、各種已綁定情況；綁定被拒（`LINE_ALREADY_BOUND`、`STUDENT_BOUND_TO_OTHER`、學員已停用）後邀請仍可用（`used_at` 仍為 null，換正確的 LINE 可綁定成功）；帳號：停用、解除綁定、取消資格後原 session 立即 401／403
- 狀態機：每個合法轉換、一個不合法轉換（409）、重送回 200；樂觀鎖 409 `STALE`
- 身體數據：同一學員同一天同項目再存一次 → 覆蓋，仍只有一筆；空白項目不建立資料

### 前端純邏輯單元測試（Vitest）
- outbox、API client、台北時間工具寫成不依賴 React 的模組，用 Vitest＋`fake-indexeddb`＋假 fetch 測試；不做元件測試（畫面由 Playwright 涵蓋，不用 Testing Library）
- outbox：同一實體合併、upsert 後刪除、「待同步 N 筆」以實體數計（同一組連按 ± 算 1 筆）、依賴標示、逐筆結果處理（`ignored` 覆蓋本機並提示、`dropped` 移除、`rejected` 保留不捨棄）、舊版 mutation 轉換；階段 6 加 Dexie 升級（`db.version(n)`）與持久化
- API client：401 single-flight（同時多個 401 只重新登入一次）、`/auth/*` 的 401 不重新登入、每個 App 生命週期最多自動重新登入 1 次、5xx 重試條件、`X-Build-Id` 不一致時只在安全時機重新載入
- 台北時間：週檢視邊界、下週同一時間、期別（5 日）在 UTC 與台北時區執行結果相同

### 端對端測試（Playwright）
- Google 流程（`__Host-` cookie 在 WebKit 的 http://localhost 設不上）只跑 Chromium
- 環境：Chromium，手機尺寸 390×844，跑全部流程；iPhone WebKit 只跑冒煙（`built` 的冒煙含 CSP 監聽）與關鍵流程（登入、課後流程）（2026-12-22 使用者決定）；`timezoneId: 'Asia/Taipei'`；`workers: 1`（共用一個 e2e 資料庫）
- 伺服器：e2e 用自己的埠、`reuseExistingServer: false`（不會誤接開發中的 `pnpm dev`）；`webServer` 寫在最上層，為一個陣列，同時啟動下面兩組（以及階段 8 起的假 Google）；project 為 `dev`／`built` × Chromium／WebKit：
  - `dev`：`wrangler dev --port 8788 --inspector-port 9230 --persist-to .wrangler/e2e-dev --env-file .env.e2e` 與 `API_PORT=8788 vite --port 5174 --mode e2e`（e2e 只讀已 commit 的 `.env.e2e`），`baseURL` 為 `http://localhost:5174`
  - `built`（只跑斷線測試）：先 `vite build --mode e2e`，再啟動 `wrangler dev --port 8789 --inspector-port 9231 --persist-to .wrangler/e2e-built --env-file .env.e2e` 提供 assets（8788 也可能先於 build 啟動，所以 `dist` 佔位檔由 predev／pre-e2e 腳本在不存在時建立，不 commit），`baseURL` 為 `http://localhost:8789`
- 資料庫：e2e 用獨立的 `coach_e2e`（`DATABASE_URL_E2E`），`wrangler dev` 以環境變數 `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` 指向它，不動開發資料；`globalSetup` 先跑 migrate；e2e 與 CI 一律用 `.env.e2e`；CI 的整合測試與 e2e 都用 service container 的 Postgres（本機整合測試用 Testcontainers）
- 斷線測試跑 `built` project；`built` 另跑一組主要頁面冒煙測試並監聽 `securitypolicyviolation`，有違規即失敗；紀錄頁與完成課程視窗不做延遲載入
- 測試用大頭貼由 `page.route` 回應，不放進 `public`
- `coach_e2e` 由 Docker Compose 的 init script 建立；CI 的 service container 設 `POSTGRES_DB` 並設定 `DATABASE_URL_E2E`
- Vitest 整合測試：只讀專用變數 `TEST_DATABASE_URL`（只在 CI 設定，指向 service container）；沒有這個變數時一律啟動 Testcontainers，絕不讀 `DATABASE_URL`；Vitest `globalSetup` 只啟動一個容器（或用 `TEST_DATABASE_URL`），migrate 一次成為範本庫 `coach_tpl`，每個 worker 以 `CREATE DATABASE test_${VITEST_POOL_ID} TEMPLATE coach_tpl` 建自己的資料庫，每個測試檔前各自 TRUNCATE（Vitest `globalSetup` 設 `DB_ENV=test`，`resetDb` 允許清單含 `test`）（套用 `resetDb` 同一份安全檢查：資料庫名稱只能是 `coach_test`／`test_*`、主機只能是本機或容器）；CI 的 service container 另建 `coach_test`（`TEST_DATABASE_URL` 連到這台伺服器，用來建範本庫與各 worker 資料庫）與 `coach_e2e` 分開
- Playwright：`globalSetup` 以 `with-db --env e2e` 跑 migrate；`playwright.config` 本機從根目錄 `.env`、CI 從環境變數讀 `DATABASE_URL_E2E`，傳給 webServer 的 `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`；fixture 用 `request` 直接呼叫 API 時也帶 `X-Dev-Now: E2E_NOW`
- 重設：`playwright.config` 設 `DB_ENV=e2e`；`e2e/fixtures/db.ts` 在每個測試前於同一行程呼叫共用的 `resetDb()`（與 `db:reset` 同一份安全檢查；`TRUNCATE … RESTART IDENTITY CASCADE` 後 seed）；`with-db` 在 CI 沒有 `.env` 時改讀 `process.env`；CI 由環境變數 `DATABASE_URL_E2E` 提供連線
- 時間：fixture 以 `page.clock.install({ time })` 設定起始時間（時間會繼續走，不用 `setFixedTime`），前端自動帶 `X-Dev-Now`（見 B4〈伺服器時間〉）；起點常數 `E2E_NOW = 2026-12-15T02:00:00Z` 由 fixture 與 seed 共用，`pnpm db:seed` 讀 `SEED_NOW`（e2e 為 `E2E_NOW`；本地開發與測試環境預設當下時間）產生相對日期；截圖前才 `page.clock.pauseAt` 固定畫面
- 登入：依 B4〈開發登入〉，fixture 寫入 `localStorage.devUser`；種子資料提供固定 sub：教練 A、教練 B、未核准者、同時是教練與學員者（階段 1 的 seed 直接寫入已綁定、已停用的學員列，不走邀請流程，連同身分選擇測試在階段 1 完成；邀請相關種子留在階段 2）；學員有大頭貼、無大頭貼、未綁定（階段 2 補上）；學員組、方案、課堂（階段 3）；動作與紀錄（階段 4）；身體數據（階段 7）；大頭貼用本機圖片 `/e2e-assets/avatar.png`，另一個同網域不存在的路徑 `/e2e-assets/missing.png`（不違反 CSP），驗證退回姓名第一個字
- 選取元素用 `getByRole`／`getByText`（順便確認按鈕有無障礙名稱），不用 CSS class
- 必測流程：
  - 課後流程：今日 → 紀錄頁 → 複製上一次 → ± 調整 → 選取一組按「刪除這組」→ 提示列「復原」→ 再刪除一組（左滑）→ 完成課程 → 剩餘堂數 → 預約下一堂（建立與略過）；排序模式以 ↑↓ 調整動作順序；數字鍵盤輸入重量後「下一步：次數」直接切到次數
  - 團課：切換學員、新增動作套用全部、完成視窗（請假與合扣扣堂勾選）
  - 斷線：`context.setOffline(true)` 新增 3 組 → 顯示「待同步 3 筆」、「完成課程」停用 → 恢復後自動上傳、重新整理無重複
  - 課表：新增課堂（選學員、日期時間、重疊提醒）、課堂詳細狀態變更與撤銷
  - 學員、方案、學員組、動作庫（含管理動作模式）、身體數據、設定
  - 學員端：邀請綁定（成功、已綁定、各種失效原因，含已有其他身分者點到失效連結時先看到原因）、紀錄、圖表趨勢、我的；確認看不到私人備註、可預約時間、同堂其他學員、學員組名稱、LINE 識別碼
  - 登入：選身分並記住、未核准畫面顯示 LINE 識別碼、切換身分、各入口的隱私說明連結（不需登入可開）
  - 權限：學員身分開教練網址被擋；教練 A 看不到教練 B 的學員
  - Google（階段 8）：webServer 另起本機假 Google 伺服器（OAuth、freeBusy、events、calendarList 固定回應，可切換 `invalid_grant`、5xx）；測連結流程與狀態、忙碌灰條、勾選日曆、同步失敗後重試、連結失效提示；種子資料可直接放一筆 `google_integrations`
  - 每個流程在 docs/07-test-plan.md 標「最早可在階段 N 執行」
- 圖表（Recharts）的座標軸與標籤文字設為 16px，不排除在檢查之外
- 易讀檢查（每頁自動）：所有可點元素 ≥ 56px、可見文字 ≥ 16px、每頁可見主要按鈕 ≤ 1（主要按鈕元件輸出 `data-variant="primary"`，以此計數；「＋新增一組」「＋新增方案」等清單內的實心按鈕不用 primary；有對話框時只算最上層對話框內的，排除 `inert`／`aria-hidden` 元素）、`@axe-core/playwright` 無嚴重問題、`reducedMotion: 'reduce'` 時內容都看得到
- 截圖：只由 `dev` × Chromium 產生審查用截圖，每頁 390×844 輸出到 `e2e/screenshots/<頁面代號>.png`（例：`coach-today.png`），頁面代號與草圖頁名的對照表放在 docs/09-ui-flows.md；CI 上傳為 artifact，作為畫面審查材料；固定日期時間（`page.clock`）與種子資料，截圖時 `reducedMotion: 'reduce'`、`animations: 'disabled'`，截圖前 `await document.fonts.ready`（中文分片字型畫面出現新字才下載），Recharts 在測試模式與 reduced motion 時設 `isAnimationActive={false}`（`animations: 'disabled'` 停不了它的 JS 動畫），並等載入畫面淡出後才截，避免截圖每次不同；載入畫面本身另以 `page.route` 暫停 `/api/me`、`reducedMotion` 截最後一格，存成 `loading.png`
- CI：PR 時就跑（階段 0 建立）；階段 5 起部署前必過，失敗則不部署

### 程式審查（全新 context）
- 由沒有參與開發的新 Claude Code 對話執行（從嚴階段 1、3、6 用 Opus 5.5），清單見根目錄 `REVIEW.md`
- 輸入：本階段（或本段）起點 SHA、`git log --oneline <起點>..HEAD`、`git diff <起點>..HEAD`、子 session 的回報（格式見 `06-tasks.md`〈派工與回報規則〉）、docs/02、03、04、07 相關章節
- 必做：
  - 開始時記下 `git status --porcelain`
  - 自己重跑 `pnpm lint`、`pnpm typecheck`、`pnpm test`（有畫面時加 `pnpm e2e`），附輸出末段與 exit code；不採信回報裡的摘要，結果與回報不一致即為必修
  - 跑 `pnpm check:acceptance <N>`（N 為本階段），並逐條對照本檔〈各 Must 驗收條件〉中最早可執行階段 ≤ N 的列：測試檔存在、標題以代號開頭、斷言真的驗證 Then 欄（不是只驗回應 200 或「有變化」）
  - 跑 `pnpm check:tests <起點>`，逐條判斷列出的刪除或停用：沒有對應的規格修改（docs commit）或回報沒有說明者為必修
  - 用 `git diff --stat <起點>..HEAD -- docs/` 與逐個 commit 的檔案清單確認：實作 commit 沒有同時改 `docs/02`、`03`、`04`、`07`（見 `CLAUDE.md`〈規範〉）
  - 檢查 `CLAUDE.md`〈規範〉中能從程式看出來的項目：`coachId` 只取自 `ctx.auth`、repository 第一個參數是 coachId、子表用複合外鍵、業務規則在 `packages/shared/rules` 並附測試、錯誤碼只用 `04-api-spec.md`〈錯誤碼〉、時間存 UTC、不用 `dangerouslySetInnerHTML`／`innerHTML`／`eval`
- 輸出：PASS／FAIL；發現分成「必修」（正確性、規格落差、安全、測試弱化、驗證結果與回報不符）與「建議」（其他）。只有必修擋下進度，建議列給使用者決定，不要求修完；不審程式風格
- 權限：審查者不改任何檔案、不 commit；結束時 `git status --porcelain` 必須與開始時相同，不同就作廢重審
- 必修修完後由同一份清單重審，通過才進下一段或下一階段

### 畫面審查（全新 context）
- 草圖不在本機截圖（需要類型的 support.js 與外部字體）：審查者讀草圖 HTML 原始碼，與實作截圖對照版面、字級、按鈕樣式、icon；docs/09-ui-flows.md 對照表標出沒有草圖的畫面（例：帳號已停用），審查時只比對設計 token 與易讀原則
- 由沒有參與開發的新 Claude Code 對話執行，只給：Playwright 截圖、草圖（畫布是 Design 類型的 artifact，`read_artifact` 讀不到；用 claude-artifacts 的 `list_files`／`read_file` 讀 `project/canvas.json`（board title 與檔名）與各 `project/*.dc.html`）、`docs/09-ui-flows.md`、`docs/02-business-rules.md`
- 範圍：只審本階段 P1「畫面」欄列出的區塊；尚未實作的區塊以空狀態或骨架代替，不算 FAIL
- 檢查：與草圖一致（版面、字級、按鈕樣式、icon）、符合設計 token 與易讀原則、文字白話、流程走得通
- 輸出 PASS／FAIL 與必修清單；FAIL 時修改後重跑 Playwright 再審，直到 PASS
