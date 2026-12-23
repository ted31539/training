# 06 開發任務

## P1. 開發階段（附學到的後端觀念、建議模型）
模型：Sonnet 5.6 ＝ 照規格寫一般程式；Opus 5.6 ＝ 核心邏輯、設計、審查、解釋觀念；Fable 5.2 ＝ Opus 調高 effort 仍卡住時才用。每階段完成後用 Opus 5.5 審查。切換用 `/model`、`/effort`。

**階段 5 延後時**：6～9 照常在本地進行，「部署前必過」的 CI 檢查等階段 5 才接上；PR 時跑的 CI 從階段 1 起就列入完成條件（見下方〈每階段完成條件〉）

**正式使用時機（2026-12-22 使用者決定）**：階段 6（斷線同步）完成前不開始正式使用。階段 5 可以先部署，但在階段 6 完成前教練不在 App 實際記錄（階段 4 的紀錄頁 outbox 只存在記憶體，重新整理或斷線時未送出的修改會遺失，見 `05-architecture.md`〈B8. 斷線同步〉〈分層〉）

**每階段完成條件**（2026-12-23 使用者核准驗證流程審查 G1～G10 後改寫）：
- commit 前由 Claude Code `PreToolUse` hook 自動執行 `pnpm lint`、`pnpm typecheck`、`pnpm test:unit`，失敗會擋下 commit（hook 寫在 `.claude/settings.json`，經使用者逐行核准後生效；hook 在 sandbox 外執行，前提同下方〈sandbox 例外〉）
- 單元／整合測試通過（`pnpm test`）
- `pnpm check:acceptance <N>` 通過：docs/07-test-plan.md 中「最早可執行階段」≤ 本階段的驗收條件，都有以代號開頭的自動化測試（標「手動」者——LINE 內 IndexedDB、真機、桌機實際 Google 授權——改以使用者確認並記錄在 docs/06-tasks.md）
- 有畫面的階段，該階段畫面的 Playwright 測試通過（含 390×844 截圖）
- 子 session 回報與總代理重跑依下方〈派工與回報規則〉
- Opus 5.6 程式審查（見 `07-test-plan.md`〈P2. 測試要求〉〈程式審查（全新 context）〉與根目錄 `REVIEW.md`）；有畫面的階段另找**全新 context** 對照草圖審查畫面（見 P2〈畫面審查〉）；必修項修完並重審通過，才進下一階段（「建議」項交給使用者決定，不擋進度）
- 從階段 1 起：使用者以 bundle 流程 push 到 `stage-N` 分支並開 PR（不必合併），CI 全綠才算完成；階段 0 的 CI 在首次 push 時驗證

**審查強度（2026-12-21 使用者決定）**：低風險階段 0、9 放寬——自動測試與 Playwright 截圖照常，Opus 審查改為一次快速審查，不另做全新 context 畫面審查（留到階段 10 一併審）；其餘階段照上方完整條件，其中 1（登入、權限）、3（扣堂）、6（斷線同步）從嚴審查

| 階段 | 內容 | 畫面（B12） | 後端觀念 | 模型 |
|---|---|---|---|---|
| 0 | monorepo（`apps/web/dist` 佔位檔由 predev 腳本建立，讓 `wrangler dev` 能啟動；頂層 `[[hyperdrive]]` 的 `id` 本地可放佔位值）、Docker Compose、Drizzle、`wrangler dev`＋Hyperdrive 本機連線、Vitest＋Testcontainers、Playwright（設定、登入 fixture 骨架（只寫 `localStorage.devUser`）、空的 seed 框架、冒煙測試只驗首頁載入與 `/api/healthz`；schema 與種子資料隨各階段增加，登入 fixture 的實際流程在階段 1 驗證）、`.env.dev.example`、根目錄 `.env.example`（B3；全是本地非機密值）、`AUTH_MODE=dev` 防護、cloudflared | —（只有冒煙測試頁） | 環境變數、migration、Serverless 執行環境 | Sonnet |
| 1 | 登入、session、login ticket、角色與多租戶 middleware、教練核准 CLI＋技術驗證（LINE 內 IndexedDB、ID token 過期時的復原方式、邀請連結經 liff.line.me 開啟、強制 CSP、手勢與自製數字鍵盤 spike 頁）＋設計 token（CSS 變數、字體載入）與共用元件（主要按鈕、次要按鈕、底部分頁鍵、細線列表列、對話框、分段切換、空狀態、提示列、icon） | 共用元件展示頁（對照草圖「設計 token v4」；只在 `VITE_APP_ENV=local` 打包，不套用「主要按鈕 ≤ 1」檢查）、載入畫面、底部分頁外框（教練端、學員端）、登入／選身分、未核准、帳號已停用、隱私說明、更多選單（LINE 識別碼、切換身分、隱私說明；其他列先放空狀態）、學員端我的（只放切換身分與隱私說明骨架） | Token 驗證、session、middleware、複合外鍵 | Opus |
| 2 | 學員與邀請 | 學員列表（姓名、大頭貼、停用）、學員詳細（頂部、概況的 LINE 綁定區、身體分頁的備註與可預約時間）、新增學員、編輯學員、學員端綁定 | REST、輸入驗證、唯一索引、條件式更新 | Sonnet |
| 3 | 設定、學員組、方案、課堂與預約、扣堂（不含 Google） | 今日、課表、新增課堂、課堂詳細、學員組詳細、新增方案、設定（課程時長）；學員列表的學員組區塊、剩餘堂數與需續約；學員詳細概況的欠堂／剩餘、方案列表、下次上課 | 交易、狀態機、樂觀鎖、計算與儲存的取捨 | Opus |
| 4 | 紀錄頁原型（含拖曳、左滑、數字鍵盤的套件評估），接著做動作庫＋訓練紀錄（實作 `/coach/sync` 伺服器端；前端紀錄頁以「本機 store → outbox 介面 → 傳送器」分層撰寫，store 與 outbox 先存記憶體、傳送器 debounce 後直接送出，見 `05-architecture.md`〈B8〉〈分層〉） | 紀錄頁、團課紀錄、完成課程、預約下一堂、動作庫、管理動作模式、編輯動作 | 一對多寫入、upsert 防護 | Opus |
| 5 | 〔待討論：本地完成後再定〕先部署測試環境、驗收後再部署正式（Workers＋Static Assets＋Hyperdrive）＋每日備份＋監控＋維運（`scripts/sql/*-role.sql`、每日清除 workflow、`student:purge`、`sessions:revoke`）（**開始實際使用前必做**；階段 6 完成前不正式使用，見上方〈正式使用時機〉） | — | 正式環境、同網域與 CORS、連線池、備份還原、日誌 | Sonnet |
| 6 | 斷線同步（把階段 4 的記憶體 store 與 outbox 換成 Dexie 持久化，加上傳排程、退避、離線提示；不改紀錄頁畫面）；完成後才開始正式使用 | 待同步／離線提示、完成課程同步中 | outbox、冪等、軟刪除、衝突處理 | Opus |
| 7 | 身體數據、圖表、學員端頁面 | 學員詳細的紀錄／圖表／身體分頁、記錄身體數據、身體數據項目、學員端紀錄／圖表趨勢／我的 | 聚合查詢 | Sonnet |
| 8 | Google Calendar（Should；約 3 段：授權流程、寫入主日曆、讀忙碌時段，見 B9）；本地完成條件：假 Google 的 Playwright 測試＋桌機 localhost 實際授權一次；真機授權待測試環境 | 設定的 Google 部分、連結流程 | OAuth、PKCE、外部 API 失敗處理、加密 | Opus |
| 9 | 本期統計（Should） | 本期統計 | 時區與期別計算 | Sonnet |
| 10 | 全面驗收：跑完整 Playwright 套件（含 A7 全部驗收條件、課後流程、學員端、斷線）；找**全新 context** 對照草圖做全部畫面審查與規格一致性審查，沒過就改、改完再審到通過 | 全部 | 端對端測試、回歸測試 | Opus |

### 派工與回報規則
- 派工 prompt 必附：起點 commit SHA、本段範圍（引用本檔任務項目）、範圍限制句「做完並檢查後就停下回報，不加沒要求的功能、檔案、抽象；有想法寫在回報最後」。給 Sonnet 的另加驗證段落「改程式就要跑真的檢查；指令沒啟動不算通過；不能跑的寫出哪項沒跑、為什麼」，effort 設 `medium` 以上；給 Opus 不加額外的自我檢查指示（避免過度驗證）
- 子 session 開工先跑 `pnpm test:unit` 與 `pnpm test`，確認起點是綠燈；不是綠燈就先回報，不開始寫
- 子 session 回報必須附：
  - 起點 SHA 與 `git log --oneline <起點>..HEAD`
  - 每個驗證指令的**原始輸出末段與 exit code**：`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm check:acceptance <N>`、`pnpm check:tests <起點>`、有畫面時 `pnpm e2e`
  - 沒跑的指令寫原因，不得寫「已通過」
  - 規格修改（`docs/02`、`03`、`04`、`07`）的 commit 與章節、所有測試修改，逐條列出
- 總代理收到後自己重跑 `pnpm test`（有畫面時加 `pnpm e2e`），審查者依 07〈程式審查（全新 context）〉自己重跑；兩者都不採信摘要，結果與回報不一致就退回
- 警訊，立即停下並告知使用者：同一錯誤反覆修不好、做了沒要求的功能、刪除或停用測試、改規格遷就實作

### 派工粒度
- 從嚴審查的階段 1、3、6 拆成 2～3 段子 session，每段各自回報與程式審查，每段開工先跑測試（見上）。建議切法：
  - 階段 1：後端登入與權限（資料表、`/auth/*`、`/me`、middleware、CLI）→ 前端 API client 與登入流程 → 設計 token、共用元件與畫面
  - 階段 3：`packages/shared/rules`（`allocate`、狀態機、合扣）→ 設定、方案、課堂、扣堂 API → 前端畫面
  - 階段 6：Dexie store 與 outbox 持久化 → 上傳排程、退避、衝突與失敗處理 → 前端提示與 `built` 斷線 e2e
- 其他階段可用一個子 session，同樣遵守開工先跑測試與回報規則

## 開工前提

### 使用者準備（階段 0 之前）
- [x] 安裝 Node（LTS）、pnpm、cloudflared，記錄版本（2026-12-23：Node v26.14.0、pnpm 12.30.1、cloudflared 2026.12.2（apt））
- [ ] `sudo apt install bubblewrap socat`（2026-12-23 已安裝：bubblewrap 0.9.0），在 Claude Code 以 `/sandbox` 確認 sandbox 可啟用
- [x] `/etc/wsl.conf` 設 `[automount] enabled=false` 並關閉 interop，之後在 Windows 執行 `wsl --shutdown`
- [x] 在 WSL 內安裝 Docker Engine（不用 Docker Desktop），Postgres 映像主版本與 Neon 相同（開工時由使用者指定主版本，寫進 docker-compose 與 CI）（2026-12-23：Docker Engine 29.10.2、Compose v5.8.1；Docker Desktop 已移除；使用者指定 **Postgres 17**）
- [ ] 在 GitHub 建立公開 repo；設定 main ruleset（必須走 PR、禁止 force push、不允許繞過）、secret scanning 與 push protection、外部 fork PR 須核准、關閉「Allow GitHub Actions to create and approve pull requests」
- [ ] 在 Windows 端準備獨立 clone（Git Credential Manager 或 GitHub Desktop；不開 WSL 工作目錄）
- [ ] 在 `/home/ted/workspace/training` 執行 `git init`、`git remote add origin https://github.com/<owner>/<repo>.git`（不帶憑證）、`git config credential.helper ""`（使用者執行）

### 使用者準備（階段 1 之前）
- [ ] 本地 LINE Login channel＋LIFF app（scope `openid profile`、Full、開啟 shareTargetPicker），channel ID 填進對應變數，channel secret 放 `~/.config/coach/local-secrets.env`（見 `05-architecture.md`〈B3〉）
- [ ] 提供隱私說明的聯絡人與申請方式

### 使用者準備（階段 1 結束前）
- [ ] Cloudflare 帳號，供 CPU 量測的骨架 Worker 部署（見 `05-architecture.md`〈B3〉〈CPU 量測時機〉；部署只由 CI 執行、使用者本人操作）

### 使用者準備（階段 5 之前）
- [ ] 測試、正式的 LINE Login channel＋LIFF app（正式設為 Published）
- [ ] Cloudflare 帳號、Neon 正式與測試專案、備份私有 repo `coach-app-backups`、age 金鑰對（私鑰存密碼管理器）
- [ ] 在 Neon SQL Editor 建立各角色（見 `05-architecture.md`〈B3〉）

### 使用者準備（階段 8 之前）
- [ ] 依 `05-architecture.md`〈B9〉「開工前教練要準備」建立 Google Cloud 專案（Personal mode）與三個 OAuth 用戶端

### 待補草圖
各階段開工前，Claude 依 `09-ui-flows.md`〈待補草圖〉把該階段的頁面補到畫布並經使用者確認。

## 各階段任務
每階段最後都要做完 P1〈每階段完成條件〉（測試與 `check:acceptance` 通過、Opus 程式審查必修項清零、有畫面時 Playwright 截圖與全新 context 畫面審查 PASS、階段 1 起 `stage-N` PR 的 CI 全綠），並把本階段實作的端點補進 `04-api-spec.md`〈端點範例〉。

### 測試先行
- 業務規則（`packages/shared/rules`）、API 端點、斷線同步（outbox、`/coach/sync`、Dexie）：先依 `07-test-plan.md`〈各 Must 驗收條件〉與〈P2. 測試要求〉寫失敗測試（標題以代號開頭），單獨一個 `test:` commit，commit 訊息附失敗輸出末段；再寫實作讓它變綠。紅燈 commit 可附只丟出「未實作」的 stub，讓 lint、typecheck 通過
- 畫面、原型（紀錄頁原型、手勢 spike）、骨架不適用，照現行 Playwright＋截圖
- 階段 1、3、6 的核心測試由另一個**只讀 docs、不看實作**的 session 先撰寫並 commit 紅燈；實作 session 只能新增測試，不得刪改這些測試，認為測試錯了就停下回報（見 `CLAUDE.md`〈規範〉）。核心測試：
  - 階段 1：登入與授權（身分選擇 403、`/auth/line` 直接回 session 的各情況、跨教練 404、學員呼叫教練 API 403、測試後門、學員身分回應不含 `lineUserId`）
  - 階段 3：`allocate`、狀態機、合扣（P2 扣堂清單與 A7 範例）
  - 階段 6：sync 與 outbox（P2〈同步〉、〈前端純邏輯單元測試〉的 outbox 與 Dexie）
- 紅燈 commit 與 hook（2026-12-23 使用者決定）：訊息以 `test:` 或 `test(範圍):` 開頭的 commit，hook 只跑 `pnpm lint`、`pnpm typecheck`，不跑 `pnpm test:unit`；其他 commit 三項都跑。因此紅燈測試仍須通過型別檢查：要測的函式還不存在時，先附只丟出「未實作」的 stub。一次指令只放一個 commit，否則照跑三項。審查時確認 `test:` commit 只含測試與 stub

### 階段 0：專案骨架
- [x] **先做這項**：起草 `.claude/settings.json`（sandbox、denyRead、`permissions.deny`）→ **使用者逐行核准**
  - 2026-12-23：使用者已核准並生效
- [x] pnpm monorepo（`apps/web`、`apps/api`、`packages/shared`）、TypeScript、ESLint（`react/no-danger` 為 error）、`onlyBuiltDependencies`（`esbuild`、`workerd`）、`minimumReleaseAge`
  - 2026-12-23：完成；`pnpm lint`、`pnpm typecheck`（含 `wrangler types`）、`pnpm install --frozen-lockfile` 通過；`onlyBuiltDependencies` 在 pnpm 12 為 `allowBuilds`
- [x] Docker Compose（Postgres＋建立 `coach_e2e` 的 init script）
  - 2026-12-23：`docker compose up -d` 成功（Postgres 17.12，init script 建立 `coach_e2e`）。第一次啟動要等初始化完成（數秒）才能 migrate
- [x] Drizzle 設定與 migrate 流程可執行（第一批資料表在階段 1）；`scripts/with-db.ts`（含 TTY、`git status` 與 `origin/main` 檢查）；`db:reset` 安全檢查
  - 2026-12-23：`pnpm db:migrate`、`db:seed`（空框架）、`db:reset` 在本機執行成功；`0000_init` 只有 `SELECT 1`，用來驗證流程。`with-db` 的遠端檢查只有單元測試，未對遠端執行
- [x] `apps/api` Hono app（`app.ts`／`index.ts` 分開）、wrangler.toml（頂層 hyperdrive 佔位、`[assets]`、`run_worker_first`、placement、`preview_urls = false`）、`/api/healthz`
  - 2026-12-23：完成，另有 `/api/healthz?db=1`（帶 `X-Health-Token`）供驗證資料庫連線；安全 header、`bodyLimit`、錯誤碼中介層在階段 1
- [x] 變數檔：`.env.dev.example`、`.env.e2e`（`VARS_PROFILE=e2e`、`TOKEN_MAC_KEY`、`HEALTH_TOKEN`、`LINE_LOGIN_CHANNEL_ID` 等測試值）、`.env.tunnel.example`、根目錄 `.env.example`、Vite 各 mode 的 `.env.*`；`vite.config` 檢查；`.gitignore` 含 `.dev.vars`
  - 2026-12-23：完成；`.env.staging`／`.env.production` 的 `VITE_LIFF_ID` 等階段 5 填、本地 `VITE_LIFF_ID` 階段 1 填；`vite.config` 檢查有單元測試
- [x] `APP_ENV`／`AUTH_MODE` 防護與 `c.var.now` middleware（`X-Dev-Now` 條件見 `05-architecture.md`〈B4〉）
  - 2026-12-23：完成，單元測試涵蓋非 local 拒絕 `AUTH_MODE=dev`、忽略 `X-Dev-Now`；開發登入的 hostname 檢查（`isDevAuthAllowed`）階段 1 的 `/auth/line` 使用
- [x] Vitest＋Testcontainers（`coach_tpl` 範本庫、`test_${VITEST_POOL_ID}`、`DB_ENV=test`）
  - 2026-12-23：`pnpm test` 7 個檔案、57 個測試全過（含 Testcontainers 的 2 個資料庫測試）
- [x] 鎖定 wrangler 版本並實測 `--env-file` 生效；healthz 在 local 回傳 `authMode`、`varsProfile`
  - 2026-12-23：wrangler 4.176.0；`--env-file` 生效（e2e 的 healthz 回 `varsProfile=e2e`、`pnpm dev` 顯示讀 `.env.dev`）。`compatibility_date` 用 `2026-12-22`：Cloudflare 以 UTC 判斷，開工時 UTC 尚未到 12-23，寫 12-23 會啟動失敗
- [x] Playwright 設定（`globalSetup` 檢查 `varsProfile=e2e`、`dev`／`built` × Chromium／WebKit、兩組 webServer、`DB_ENV=e2e`、登入 fixture 骨架、空 seed 框架、冒煙測試）→ **停下，請使用者執行 `pnpm exec playwright install-deps`**
  - 2026-12-23：使用者已執行 `install-deps`；`pnpm e2e` 12 個冒煙測試全過（`dev`／`built` × Chromium／WebKit）
- [x] `pnpm tunnel` 腳本骨架（cloudflared＋LIFF Endpoint 更新）
  - 2026-12-23：骨架完成（`scripts/tunnel.ts`），未實測；依賴 `apps/api`、`apps/web`
- [ ] CI：PR 時跑 lint、Vitest、Playwright（service container Postgres、`permissions: {}`、Action 釘 SHA 並列出來源、Dependabot（actions、npm，含 cooldown）、檢查 workflow 不得使用 `pull_request_target`）
  - 2026-12-23：workflow、Dependabot、workflow 檢查已寫，Action 已釘 SHA；本機各步驟通過，尚未在 GitHub 上跑過（需 push 與開 PR，使用者執行）
- [x] 實測：sandbox 下 docker、Testcontainers、wrangler dev、Playwright 都能跑；不通的指令記錄在下方「sandbox 例外」
  - 2026-12-23：完成，結果與例外見下方
- [ ] 實測：Claude Code 內 `git push`、`git credential fill`、`cat`／`docker run -v` 讀 GitHub token 全部失敗；**使用者**在 Windows 端走一次 bundle → fetch → push，確認測試 hook 沒有執行
  - 2026-12-23：`git credential fill`（github.com）回 `fatal: could not read Username ... terminal prompts disabled`，拿不到憑證；repo 的 `credential.helper` 為空、remote 不帶憑證；開工前已確認 WSL 內沒有 GitHub 憑證。`git push` 到測試分支 `test/push-should-fail` 失敗（exit 128，sandbox 網路擋下 github.com：`CONNECT tunnel failed, response 403`）。`cat`／`docker run -v` 讀 token：使用者決定不另外實測，以「WSL 內沒有 GitHub 憑證」為前提；之後若在 WSL 放入憑證，要重新評估。尚未做：Windows 端 bundle → fetch → push 與測試 hook

sandbox 例外（在 sandbox 外執行的指令；2026-12-23 使用者決定用 `excludedCommands` 排除，不開 `allowAllUnixSockets`；設定在 `.claude/settings.local.json`，不進 git）：`docker *`、`pnpm test *`、`pnpm e2e *`、`pnpm dev *`、`pnpm db:migrate *`、`pnpm db:seed *`、`pnpm db:reset *`（沒有 ` *` 的寫法只比對完全相同、不帶參數的指令；整行指令都符合才會排除，含 `cd`、`&&` 串接其他指令、重新導向時仍在 sandbox 內，所以這些指令要單獨一行執行；2026-12-23 實測 `docker ps` 可在 sandbox 外執行）。原因：Docker socket 在 sandbox 內被封鎖，且 sandbox 內每個指令有獨立網路，連不到本機 Postgres 與 `wrangler dev`。這些指令不受 denyRead 保護，執行時 `~/.config/coach/` 的機密檔須為空，WSL 內不得有 GitHub 憑證。Claude Code 的 command hook（commit 前的 `pnpm lint`、`pnpm typecheck`、`pnpm test:unit`）同樣在 sandbox 外執行，前提相同

sandbox 實測紀錄（2026-12-23）：

| 指令／動作 | 結果 |
|---|---|
| `mkdir apps/api`（`apps/web` 同） | `mkdir: cannot create directory ‘apps/api’: Read-only file system`。`apps/` 尚不存在時，sandbox 為了保護 `apps/api/.env.tunnel`、`.dev.vars` 掛上唯讀佔位目錄（推測）。處理：使用者在 sandbox 外執行 `mkdir -p apps/api apps/web`，之後再確認 |
| `docker version`、`docker compose up -d` | `permission denied while trying to connect to the docker API at unix:///var/run/docker.sock` |
| `pnpm test`（資料庫測試，Testcontainers） | `Error: Could not find a working container runtime strategy`；`pnpm test:unit` 通過 |
| `tsx <腳本>` | `Error: listen EPERM: operation not permitted /tmp/claude-1000/tsx-1000/293.pipe`（Unix socket）。改用 `node --import tsx <腳本>` 後可執行，不需例外 |
| `pnpm add`／`npm view` | 預設的快取與執行目錄唯讀（`ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`、`EROFS`）；把 `XDG_*`、`npm_config_cache` 指到暫存目錄後可執行。pnpm store 改放 `.pnpm-store/`（`pnpm-workspace.yaml`） |
| `pnpm exec playwright install chromium webkit` | 下載網域可連；預設目錄 `~/.cache/ms-playwright` 唯讀（`EROFS ... __dirlock`）。改下載到暫存目錄可完成，但缺系統函式庫（待 `install-deps`） |
| `wrangler dev`（經 `pnpm dev`、`pnpm e2e`，sandbox 外） | 正常；`pnpm dev` 的 api 在 8787、web 在 5173 |
| `docker compose up -d`、`pnpm test`、`pnpm e2e`、`pnpm db:migrate`／`db:seed`／`db:reset`（單獨一行，sandbox 外） | 全部可執行 |
| `pnpm install`／`add`（sandbox 內） | 除 `XDG_*`、`npm_config_cache` 外，`XDG_RUNTIME_DIR` 也要指到暫存目錄，否則 `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK` |
| `pnpm lint`、`typecheck`、`test:unit`、`build`（sandbox 內） | 可執行；wrangler 嘗試連 `api.github.com`、`sparrow.cloudflare.com`、`workers.cloudflare.com` 被擋，不影響結果（不需加進允許清單） |

注意（依 Claude Code 的 sandbox 說明）：Linux 上每個 sandbox 指令有自己的網路空間，`localhost` 連不到 sandbox 外的服務，所以資料庫測試、`db:migrate`、`wrangler dev`、e2e 都在 sandbox 外執行。

Docker socket（2026-12-23 查官方文件）：Linux／WSL2 上 `sandbox.network.allowUnixSockets` 會被忽略，只能用 `allowAllUnixSockets: true`（會一併開放所有 Unix socket，含 Docker 與 WSL interop socket）或把 `docker` 放進 `excludedCommands`；Testcontainers 由 Node 行程連 socket，實測後兩者擇一並與使用者確認。目前 `.claude/settings.json` 兩者都未開。

### 階段 1：登入與共用元件
- [x] 核心測試（另一個只讀 docs 的 session 撰寫並 commit 紅燈，見〈測試先行〉）
  - 2026-12-23：74 條紅燈（`test:` commit `a2703aa`），總代理重跑確認都是功能未實作
- [x] 資料表：`line_users`、`coaches`、`students`、`auth_sessions`、`login_tickets`（含複合外鍵與唯一約束）
- [x] `POST /auth/line`（LINE 驗證與開發登入）、`/auth/select`（伺服器重新核對身分）、`/auth/logout`、`GET /me`（`lineSubHash`）；HMAC token；session 滑動延長與 90 天上限
- [x] 預設拒絕、角色 middleware、`ctx.auth`、多租戶 repository 規範；錯誤 middleware 與錯誤碼
- [ ] 速率限制 middleware（local 放行，假 limiter 整合測試）、`bodyLimit`、安全 header（`secureHeaders`、Vite 外掛產生 `_headers`）
- [x] `coach:approve`／`coach:revoke` CLI
- [ ] 每次請求的日誌（見 `05-architecture.md`〈B10. 錯誤處理與日誌〉）
- [ ] 前端：`liff.mock.ts`（B4 列出的方法）、API client（`X-Dev-Now`、401 重新登入（`/auth/*` 不觸發、single-flight、每個 App 生命週期最多 1 次，見 `05-architecture.md`〈B10. 錯誤處理與日誌〉）、5xx 重試、`X-Build-Id` 比對與安全時機重新載入、`vite:preloadError` 重載一次）、登入流程與畫面判斷（`/auth/line` 直接回 session 的情況）、邀請碼先存記憶體並在 `liff.init` 後一次清除網址、切換身分與登出清除本機資料；query key 以身分為前綴
- [ ] 前端純邏輯單元測試（Vitest）：API client（401 single-flight 與次數上限、重試條件）、台北時間工具（見 `07-test-plan.md`〈前端純邏輯單元測試〉）
- [ ] CI 首屏大小檢查（首屏 JS ≤ 150 KB gzip、首屏字型 ≤ 150 KB；實測後可調，見 `05-architecture.md`〈B3〉〈CI 與供應鏈〉）
- [ ] 設計 token（CSS 變數、`focus.ring`；字體：中文用系統字型、只自架 Noto Serif TC 600，Fraunces／Inter Tight 只取數字與拉丁子集）、共用元件、icon、載入畫面、底部分頁外框（`env(safe-area-inset-*)`、`viewport-fit=cover`）
- [ ] 畫面：P1 階段 1 畫面欄全部
- [ ] 種子：教練 A、B、未核准者、同時是教練與學員者、已綁定與已停用學員（直接寫入）
- [ ] 測試：身分選擇 403、測試後門、跨教練 404、學員呼叫教練 API 403、學員身分的 `/me`／`/auth/*` 不含 `lineUserId`
- [ ] 技術驗證（手動，使用者確認）：`pnpm tunnel` 在真機 LINE 開啟、IndexedDB 可用、ID token 過期時的復原、邀請連結經 `liff.line.me` 開啟後邀請碼仍讀得到、以強制 CSP 跑 `liff.init`／`getIDToken`／`shareTargetPicker`／`openWindow`（依結果更新 `05-architecture.md`〈B3〉〈安全 header〉）
- [ ] 手勢 spike 頁（只在 local 打包）：左滑刪除、長按拖曳、自製數字鍵盤、底部固定操作列＋safe area，在 iOS／Android 的 LINE 各試一次（手動，使用者確認；結果供階段 4 套件評估）
- [ ] CPU 量測（2026-12-23 使用者決定）：以 CI 部署不含真實資料的骨架 Worker（使用者本人操作），量 `/me` 與典型寫入的 CPU 時間，結果記在這裡；超過 10ms 時先與使用者討論架構調整

### 階段 2：學員與邀請
- [ ] 學員 CRUD、停用／啟用、備註與可預約時間；邀請產生、核銷、解除綁定；立即失效
- [ ] 前端：學員列表、學員詳細（頂部、概況綁定區、身體分頁兩個文字欄）、新增學員、編輯學員、學員端綁定頁、邀請連結與 `shareTargetPicker`
- [ ] 種子：學員有大頭貼、無大頭貼、未綁定
- [ ] 測試：邀請各情況、帳號失效、學員端資料範圍、大頭貼退回

### 階段 3：方案、課堂、扣堂
- [ ] 核心測試（另一個只讀 docs 的 session 撰寫並 commit 紅燈，見〈測試先行〉）
- [ ] `packages/shared/rules`：扣堂 `allocate`、狀態機、合扣判斷（P2 列出的單元測試）
- [ ] 設定、學員組（含 `GET /coach/groups/:id`）、方案、餘額；課堂、預約、狀態、請假扣堂、override、改扣法、團課成員、next-draft、重疊與補登提醒
- [ ] 前端：今日、課表、新增課堂、課堂詳細、學員組詳細、新增方案、設定（課程時長）、學員列表與詳細的堂數區塊
- [ ] 種子：學員組、方案、課堂
- [ ] 測試：並發移除、樂觀鎖、狀態機、各 Must 驗收條件
- [ ] Node 上量扣堂計算耗時

### 階段 4：紀錄頁與動作庫
- [ ] 與使用者確認 `05-architecture.md`〈B8〉的 mutation 格式與 `/coach/sync`
- [ ] 紀錄頁原型（依階段 1 手勢 spike 的結果）；評估拖曳、左滑、數字鍵盤套件 → **依 P3 詢問使用者**
- [ ] 前端紀錄資料層：本機 store（記憶體）→ outbox 介面（mutation 帶 `v`、`dependsOn`；同一實體合併；「待同步 N 筆」以實體數計）→ 傳送器（debounce 300ms 後送出、處理逐筆結果）；介面要讓階段 6 只換實作（見 `05-architecture.md`〈B8〉）
- [ ] 動作模式、動作、別名搜尋；`/coach/library`；教練第一次登入時建立預設動作模式
- [ ] 紀錄 API（`GET .../log`、團課整堂、上一份紀錄、各動作最近一次數字）、`POST /coach/sync` 伺服器端
- [ ] 前端：紀錄頁、團課紀錄、完成課程、預約下一堂、動作庫、管理動作模式、編輯動作
- [ ] 種子：動作與紀錄
- [ ] 測試：課後流程、團課流程 e2e；outbox 合併、依賴、逐筆結果處理的前端純邏輯單元測試；`/coach/sync` 時鐘上限、reorder、`deleteLog`、前一版 `v` 相容的整合測試
- [ ] **停下，主動提出階段 5（部署）的討論**

### 階段 5：部署〔待討論〕
- [ ] 與使用者確認部署方式與時機後，再把這裡拆成任務（B3 部署流程、B10 監控、B11 備份還原、維運 CLI 與角色（`admin_cli` 已合併原 `purge_cli`）、各「階段 5 查證」項目）
- [ ] 同時決定 `05-architecture.md` 標〔待討論：階段 5 開工前決定〕的項目：〈B3〉migration 相容規則（expand／contract、Neon branch 快照）、〈B11〉還原時間目標（RTO）與還原後清空 session
- [ ] 提醒：階段 6 完成前不正式使用（見 P1〈正式使用時機〉）

### 階段 6：斷線同步
- [ ] 與使用者確認 `05-architecture.md`〈B8〉草案
- [ ] 核心測試（另一個只讀 docs 的 session 撰寫並 commit 紅燈，見〈測試先行〉）
- [ ] 把階段 4 的記憶體 store 與 outbox 換成 Dexie（從 `db.version(1)` 定義全部 store）；上傳排程（App 啟動、`online`、回到前景、每 15 秒）、退避、衝突與失敗處理、需網路操作前清空佇列；本機舊版 mutation 的版本轉換
- [ ] 前端：待同步／離線提示、完成課程同步中
- [ ] 測試：同步各情況（P2）、`built` 斷線 e2e、Dexie 升級與 outbox 持久化的前端純邏輯單元測試（`fake-indexeddb`）
- [ ] 完成後告知使用者可以開始正式使用（若階段 5 已完成）

### 階段 7：身體數據、圖表、學員端
- [ ] 身體數據項目與紀錄、progress API、學員端各端點
- [ ] 前端：學員詳細紀錄／圖表／身體分頁、記錄身體數據、身體數據項目、學員端紀錄／圖表趨勢／我的
- [ ] 種子：身體數據
- [ ] 測試：學員端資料範圍擴充到所有學員端端點、學員之間 404

### 階段 8：Google Calendar（Should）
- [ ] 與使用者確認 `05-architecture.md`〈B9〉草案，含〔待討論：階段 8 開工前決定〕的 Google 寫入時機
- [ ] 授權流程、寫入主日曆、讀忙碌時段、失敗重試；假 Google 伺服器
- [ ] 前端：設定的 Google 部分、連結流程、選時間頁灰條
- [ ] 手動（使用者確認）：桌機 localhost 實際授權一次
- [ ] 〔待討論〕真機 Google 授權：測試環境部署後再做

### 階段 9：本期統計（Should）
- [ ] `/coach/stats`、本期統計頁、期別與時區測試

### 階段 10：全面驗收
- [ ] 完整 Playwright 套件、全新 context 全部畫面審查與規格一致性審查到 PASS
