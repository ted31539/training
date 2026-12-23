# 05 系統架構

## B1. 技術選型
| 項目 | 選擇 | 理由 |
|---|---|---|
| Repo | pnpm monorepo：`apps/web`、`apps/api`、`packages/shared` | 前後端共用型別、驗證、業務規則 |
| 前端 | React + Vite + TypeScript（SPA）、TanStack Query（`@tanstack/react-query`）、`react-router`、`@line/liff`、Recharts | 使用者熟悉 React；LIFF 不需 SEO／SSR，純靜態可免費託管；TanStack Query 管伺服器狀態；`/privacy` 深連結、底部分頁、學員詳細分段需要路由，不自寫 |
| UI 元件 | 自製元件＋B12 設計 token（CSS 變數），不用整套元件庫；階段 4 只為拖曳排序、左滑刪除、數字鍵盤評估小套件（〔待決定〕，依 P3 先詢問；手勢與自製數字鍵盤的真機可行性先在階段 1 技術驗證，見 `06-tasks.md`〈階段 1：登入與共用元件〉） | 視覺風格是自訂的鋼琴黑與網格，整套元件庫幾乎都要覆寫 |
| 本機儲存 | IndexedDB（Dexie＋`dexie-react-hooks`） | 斷線紀錄與上傳佇列（分層見 B8） |
| 後端 | Hono（TypeScript）跑在 Cloudflare Workers（開 `nodejs_compat`） | 同語言、前後端共用規則；冷啟動幾乎為零；框架輕，middleware、路由、交易看得清楚；必要時可搬到 Node |
| DB 連線 | Cloudflare Hyperdrive（連線池）＋ `pg` driver | Workers 每次請求重新連線太慢，Hyperdrive 在資料庫附近保持連線；支援交易與 `SELECT … FOR UPDATE`；測試與正式用同一個 driver |
| 資料庫 | PostgreSQL | 交易、約束、partial unique |
| ORM | Drizzle ORM + drizzle-kit migration | 寫法接近 SQL，順便學 SQL；約束可直接定義 |
| 驗證 | Zod（`packages/shared`） | 前端表單、後端 request 共用 |
| 業務規則 | 純函式放 `packages/shared/rules`（扣堂、狀態機、圖表指標） | 前後端共用、好寫單元測試 |
| 其他已核准套件 | 型別套件 `@types/node`、`@types/react`、`@types/react-dom`、`@types/pg`（2026-12-23 使用者核准，DefinitelyTyped 發布，只含型別）；`@fontsource/*`、`uuid`（UUIDv7）、`tsx`（跑 scripts）、ESLint（含 `eslint-plugin-react`）、`testcontainers`、`@playwright/test`、`@axe-core/playwright`、`@sentry/react`、`@sentry/cloudflare`、`dexie`、`zod`、`drizzle-orm`、`drizzle-kit`、`pg`、`hono`、`wrangler`、`vitest`；2026-12-22 使用者一次核准的前端基礎套件：`@tanstack/react-query`（TanStack Query 的 React 套件正式名稱）、`react-router`、`dexie-react-hooks`、`fake-indexeddb`（dev）、`@vitejs/plugin-react`（dev）、`typescript-eslint`（dev）；先不用 Testing Library（元件測試由 Playwright 涵蓋，前端只做純邏輯單元測試，見 P2）；**安裝前仍核對 npm 官方套件名稱與發佈者**（防止名稱相似的惡意套件） | P3「新增套件先詢問」只適用此表與上表以外的套件 |
| 測試 | Vitest（Node 環境，不用 workerd pool）；規則用單元測試；前端純邏輯（outbox、API client、台北時間工具）用 Vitest＋`fake-indexeddb` 單元測試（見 P2〈前端純邏輯單元測試〉）；API 整合測試用 Testcontainers 起 Postgres，以 `app.request(path, init, { HYPERDRIVE: { connectionString }, ...env }, fakeCtx)` 直接呼叫 Hono app（`fakeCtx.waitUntil` 收集 promise，測試結束時 await）；`app.ts` 只放 Hono app，`index.ts` 才包 Sentry 並 export，測試只引入 `app.ts`；workerd 專屬行為在 `wrangler dev` 手動驗證；端對端用 **Playwright**（見 P2〈端對端測試〉） | 扣堂與多租戶隔離要有測試保護；畫面流程要有自動化保護 |
| 本地 | Docker Compose（Postgres）＋ `wrangler dev`（Hyperdrive 用 `localConnectionString` 指到本機 DB）；後端 `AUTH_MODE=dev` 模擬 LINE 身分；需真機時用 cloudflared quick tunnel（見 B3〈環境〉） | 不必每次在手機 LINE 測 |

## B2. 架構
```mermaid
flowchart LR
  subgraph LINE App
    W[LIFF 網頁<br>React + IndexedDB]
  end
  CDN[同一個 Worker 的 Static Assets] -. 靜態檔 .-> W
  W -- HTTPS JSON + Bearer --> API[API<br>Hono on Cloudflare Workers]
  W -- liff.init / getIDToken --> LP[LINE Platform]
  API -- 驗證 ID Token --> LP
  API -- Hyperdrive --> DB[(Neon PostgreSQL)]
  API -- OAuth / Events --> GC[Google Calendar]
  GH[GitHub Actions] -. 每日 pg_dump .-> DB
```

## B3. 部署（全部免費方案）
| 元件 | 平台 | 區域 |
|---|---|---|
| 前端 | 同一個 Worker 的 Static Assets（每個環境各一個 LIFF app，見〈環境〉） | 靜態檔由全球邊緣直接提供；與 API 同網域，沒有 CORS 預檢，省一次往返 |
| 後端 | Cloudflare Workers 免費方案（每天 10 萬次請求） | 固定在資料庫附近執行：`[placement] region = "aws:ap-southeast-1"`（不用 Smart Placement，流量少時不會生效） |
| 資料庫 | Neon Postgres 免費方案，主版本 17（本地 Docker、CI service container、備份用 `postgresql-client` 都用 17；2026-12-23 使用者指定） | AWS `ap-southeast-1`（新加坡） |

- 冷啟動：Workers 幾乎沒有；Neon 閒置休眠，喚醒約 0.5～1 秒（A4 已接受）
- 免費方案限制：每次請求 CPU 時間 10ms（等待資料庫與外部 API 不算）；不做大量運算或密碼雜湊；超過時再升級付費方案（每月 5 美元）
  - **CPU 量測時機（2026-12-23 使用者決定：採選項 ②，階段 1 結束時量）**（後端審查 16）：Sentry 包裝、Zod parse、Drizzle 組 SQL、`allocate`、JSON 序列化都在同一個請求裡，萬一超過 10ms，影響的是架構選擇（例如要不要用 Drizzle），不是小調整。選項：① 維持階段 5 才量（優點：階段 0～4 照原計畫只在本地，不提早處理部署；缺點：階段 5 若延後，發現超標時已寫完大量程式，改動成本高）② 審查建議：階段 1 結束時先部署一個不含真實資料的骨架 Worker（staging 或任何免費 Worker），量 `/me` 與典型寫入的 CPU 時間（優點：在架構還能改時就知道結果；缺點：要提早做一部分階段 5 的部署設定，與「階段 0～4 都只在本地」不同）。不論選哪個，審查另建議 DB middleware 改成 lazy（被 HMAC、速率限制擋下的請求不建立 `pg` Client）。骨架 Worker 的部署同樣只由 CI 執行、使用者本人操作（見〈部署〉），不放真實資料；量完把結果記在 `06-tasks.md`〈階段 1〉
- 不需綁信用卡，沒有意外費用
- 為什麼固定位置：一次寫入約 6～8 次資料庫來回，Worker 若在台灣、DB 在新加坡，每次約 40ms，會超過 0.2 秒目標；放在新加坡則每次約 1～2ms。階段 5 實測 p95
- Hyperdrive（免費方案可用）：
  - **關閉查詢快取**：`wrangler hyperdrive create/update --caching-disabled`，測試與正式都要關（預設會快取，會讀到舊的堂數、失效的 session）
  - 來源用 Neon 直連字串（非 `-pooler`），避免兩層連線池
  - 免費限制：每天 10 萬次查詢（UTC 0 點重置）、每個設定約 20 條連線、最多 10 個設定
  - transaction mode：交易與 `SELECT … FOR UPDATE` 可用；不可依賴 session 層級狀態（交易外的 `SET`、advisory lock）；時區在 SQL 寫 `AT TIME ZONE 'Asia/Taipei'`
- 連線生命週期：每個請求由 middleware `new Client({ connectionString: c.env.HYPERDRIVE.connectionString })`，用 `drizzle-orm/node-postgres` 包成 `c.var.db`，結束時 `c.executionCtx.waitUntil(client.end())`；**不可建立全域 Pool 或 db**（Workers 禁止跨請求共用 I/O 物件）；`pg` ≥ 8.16.3；`compatibility_date` 設為開工當天
- `coach:approve` 等 CLI 在本機執行，連線字串見變數表「本機 `.env`」
- **環境（以 `APP_ENV` 區分）**：
| 環境 | `APP_ENV` | 用途 | 資料庫 | 狀態 |
|---|---|---|---|---|
| 本地 | `local` | 開發、單元／整合／Playwright 測試 | Docker Postgres | 先做；階段 0～4 都只在本地 |
| 測試 | `staging` | 真機 LINE 驗證、部署前驗收 | 另開一個 Neon 專案（空庫，免費；不用分支：分支會複製正式資料，schema-only 分支又缺 migration 紀錄）；由部署流程 `drizzle-kit migrate` 從零建立，只在第一次建庫時以手動觸發的 workflow 執行 `DB_ENV=staging pnpm db:seed`（`SEED_NOW=now`；`SEED_COACH_LINE_SUB` 取自 staging Environment secret，不用 workflow 輸入值，讓種子教練綁到本人、真機登入即可看到；取得方式：先在測試環境登入一次，從未核准畫面看 LINE 識別碼（不同 LINE provider 的 userId 不同）；seed 對 `line_users` 用 upsert）；一般部署不 seed | 〔待討論：本地完成後再決定部署方式與時機〕 |
| 正式 | `production` | 教練實際使用 | Neon 主分支 | 測試環境驗收通過後才部署 |
  - 每個環境各自一份設定，程式只讀 `APP_ENV` 與對應變數，不寫死網址或金鑰；`APP_ENV` 只要不是字串 `local`（含缺少或打錯）一律當正式環境處理，`X-Dev-Now`、`AUTH_MODE=dev`、`GOOGLE_OAUTH_BASE`／`GOOGLE_API_BASE`／`LINE_API_BASE` 覆寫只在剛好等於 `local` 時生效，且 `VARS_PROFILE=tunnel`（公開網址）時一律忽略這三個 `*_BASE` 覆寫（`X-Dev-Now` 的條件見 B4〈伺服器時間〉）；`AUTH_MODE=dev` 只在 `local` 可用（其他環境一律拒絕）
  - 本地：`apps/api/.env.dev`（從 `.env.dev.example` 複製）＋ Vite `.env.development`；測試、正式：wrangler `[env.staging]`、`[env.production]` 與各自的 secret
  - LINE（LIFF app）、Google OAuth 回呼網址、Sentry 環境標籤，每個環境分開；本地另建一個 LIFF app（獨立 LINE Login channel），供真機在 LINE 裡測試（階段 1 的技術驗證就靠它，不需要測試環境）：
    - 免費做法：cloudflared **quick tunnel**（不需自有網域；網址每次會變）；`pnpm tunnel` 一次啟動：cloudflared、`wrangler dev --env-file .env.tunnel`、`vite build --mode tunnel`（由 `wrangler dev` 直接提供靜態檔，不公開 Vite 開發伺服器）；開通道前先檢查 `/api/healthz`（見變數表）；之後再用 `LOCAL_LINE_LOGIN_CHANNEL_SECRET` 換 channel access token，以 LIFF Server API 把本地 LIFF 的 Endpoint URL 更新成新網址；不碰其他變數檔，所以不影響開發與 e2e
    - 真機設定組合（由 `pnpm tunnel` 套用）：後端 `AUTH_MODE=line`、前端 `VITE_AUTH_MODE=line`（不需設定 Vite `allowedHosts`）；其他（資料庫、`APP_ENV=local`）不變
    - `AUTH_MODE` 只有 `dev`／`line` 兩個值，未設定時為 `line`
  - **開工前使用者準備（LINE）**：本地、測試、正式各建一個 LINE Login channel，各自加一個 LIFF app（scope `openid profile`、大小 Full、開啟 shareTargetPicker），把 channel ID 與本地 channel secret 填進對應變數；**本地部分是階段 1 開工前提**（寫進 docs/06-tasks.md），測試、正式的部分在階段 5 前（正式的 LINE Login channel 須設為 Published）
  - 檔案位置：wrangler.toml 與 Worker 變數檔（`.env.dev`、`.env.dev.example`、`.env.e2e`、`.env.tunnel`）放 `apps/api/`；Vite 的 `.env.*` 放 `apps/web/`；本機 `.env`（Node 腳本）放 repo 根目錄；`[assets] directory` 以 wrangler.toml 所在位置為準寫 `../web/dist`
  - 靜態檔設定（wrangler.toml `[assets]`）：`directory = "../web/dist"`、`not_found_handling = "single-page-application"`、`run_worker_first = ["/api/*"]`（否則外部瀏覽器直接開 `/api/google/start`、`/api/google/callback`、`/api/healthz` 會拿到 index.html）；B7 所有路徑（含 healthz、google）都在 `/api` 下
  - 本地同網域：Vite `server.proxy` 把 `/api` 轉到 `http://localhost:${API_PORT}`（`wrangler dev`，預設 8787），前端一律呼叫相對路徑 `/api`，因此本地也不需要 CORS
  - wrangler.toml 頂層（local）也要有 `[[hyperdrive]]` binding 並設定 `localConnectionString`；`[env.*]` 不繼承頂層，各自寫一次
  - CI 測試 job 一律 `APP_ENV=local`、`AUTH_MODE=dev`，以 service container 跑 Postgres；PR 時就跑（階段 0 建立），「部署前必過」於階段 5 接上
- **安全 header**：靜態檔用建置產生的 `dist/_headers`（階段 5 驗證生效），API 用 Hono `secureHeaders`：`Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://profile.line-scdn.net https://sprofile.line-scdn.net; connect-src 'self' https://api.line.me https://*.line-scdn.net <由 Vite 外掛從 `VITE_SENTRY_DSN` 取出的實際主機>; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`（由 Vite 外掛依 mode 產生 `dist/_headers`：tunnel、staging 輸出 `Content-Security-Policy-Report-Only`，`e2e` 與 production 強制（Playwright `built` project 在本地先抓 CSP 違規）；`report-uri` 指向 Sentry 的 Security（CSP）端點（CSP 報告不經 `beforeSend`，Sentry 專案另設伺服器端 Advanced Data Scrubbing 遮蔽 `invite=`、`code=`、`liff.state=` 的值）；production 首次部署前，staging 的 Report-Only 必須零違規；staging 之後也改為強制；本地 `dev`（Vite 開發伺服器，HMR 需要 inline script）以 Vite `server.headers` 輸出 Report-Only，只在瀏覽器 console 看違規、不送 `report-uri`；tunnel 平時 Report-Only，階段 1 真機技術驗證時另以強制模式跑一次 `liff.init`／`getIDToken`／`shareTargetPicker`／`openWindow`，依實測把允許的來源寫回本段）；LIFF 可能需要、目前未列的來源〔待查證：階段 1 真機實測〕：`https://access.line.me`（connect-src，外部瀏覽器登入轉址）、`https://liffsdk.line-scdn.net`、`frame-src`／`worker-src`（目前落到 `default-src 'self'`，若 LIFF 在部分 API 使用 iframe 或 worker 需明列）；`Strict-Transport-Security: max-age=31536000`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`；`/api/*` 加 `Cache-Control: no-store`；字體（2026-12-22 使用者決定）：內文、標題等中文一律用系統字型（iOS PingFang TC、Android Noto Sans CJK TC），不下載中文無襯線字檔；只自架 Noto Serif TC 600（用 `@fontsource/*` 的 unicode-range 分片版本，只用在學員名與頁面標題）；Fraunces、Inter Tight 只取數字與拉丁子集；不連 Google Fonts；`font-display: swap`；首屏大小預算見〈CI 與供應鏈〉；index.html 不放 inline script（載入畫面結構寫在 index.html、CSS 放外部檔）；前端入口設 Zod `z.config({ jitless: true })`，避免 `new Function` 觸發 CSP
- **速率限制**（rate-limit binding 只寫在 `[env.staging]`、`[env.production]`；`APP_ENV=local` 且沒有 binding 時 middleware 直接放行，非 local 卻沒有 binding 一律拒絕請求（回 500 `INTERNAL`；`/api/healthz` 例外：有 binding 就限流，沒有也照樣回應，才能判斷哪裡壞了，2026-12-23 使用者決定）；另以注入假 limiter 的整合測試驗證 429 與前端退避）：所有 `/api/*` 在查資料庫前先做每 IP 限制（每分鐘 300 次；每 session 的限制只在 token 驗證通過後才套用）並先驗 token 的 HMAC 簽章（見 B4〈Session〉）；用 Workers Rate Limiting binding（階段 5 查證免費方案可用；不可用時改以 DB 計數表限制 `/auth/*`，並同步修改「非 local 沒有 binding 一律拒絕」與部署前的 binding 檢查）：`/auth/*`、`/google/*` 每 IP 每分鐘 20 次，已登入請求每個 session 每分鐘 120 次，超過回 429（前端 outbox 遇 429 退避）；`POST /auth/line` 驗完 ID token、查 DB 之前，再以 LINE sub 限制（每 sub 每 60 秒 5 次；Rate Limiting binding 的 period 只能 10 或 60 秒，階段 5 依官方文件確認，binding 不可用時同樣改用 DB 計數表）；Worker secret `BLOCKED_LINE_SUBS`（sub 的雜湊；用 secret 才不會被下次部署覆蓋）命中直接拒絕、不查 DB，供事故時封鎖；每 IP 每分鐘 300 次是保護資料庫，不保護每日請求額度；接受的殘餘風險：①匿名洪水可耗光 Workers 每日 10 萬次請求（被擋的 429 也計數；workers.dev 無自有網域不能用 WAF），當天 App 停擺到 UTC 0 點 ②任何能登入 LINE 的帳號都可能以低頻請求耗盡 Hyperdrive 每日查詢數或 Neon 每月運算額度；以 Cloudflare 用量通知／儀表板與 Neon 用量每週檢查來發現，處置見 B11〈事故應變〉
- **CI 與供應鏈（public repo）**：所有 workflow 頂層 `permissions: {}`，job 內只開需要的權限；禁止 `pull_request_target` 與會 checkout PR 程式碼的 `workflow_run`；第三方 Action 一律釘 commit SHA（SHA 由 AI 以 WebFetch 查官方 release 頁取得並在 PR 說明列出來源，使用者 push 前核對；不得自行編造）；開 Dependabot（actions、npm）與 GitHub secret scanning、push protection（public repo 免費）；Settings 設「外部 fork PR 須核准才跑 workflow」；CI 一律 `pnpm install --frozen-lockfile`，pnpm `onlyBuiltDependencies` 白名單（階段 0 先列 `esbuild`、`workerd`）（其餘套件不跑 install script）；migrate job 只安裝 drizzle-kit 所需套件（`pnpm --filter`）；build job 不掛 Environment，執行 `vite build --mode <env>` 與 `wrangler deploy --dry-run --outdir <dir>`，產出 artifact；deploy job 對這份打包結果執行 `wrangler deploy --no-bundle`；pnpm `minimumReleaseAge`（3 天）與 Dependabot cooldown 避開剛被投毒的新版本；wrangler.toml 設 `preview_urls = false`；`staging` Environment 也限定 `main`；`CLOUDFLARE_API_TOKEN` 只給 Workers Scripts:Edit（Hyperdrive 設定由使用者在主控台或臨時 token 處理），不用 Global API Key（同一 token 能部署兩個環境，是接受的殘餘風險；要完全隔離可為 staging 另開免費 Cloudflare 帳號）；seed、migrate 不印出任何資料列；**首屏大小檢查**（PR 時就跑，階段 1 建立）：以腳本統計 `vite build` 產物中首屏載入的 JS（gzip）與首屏字型檔大小，預算首屏 JS ≤ 150 KB（gzip）、首屏字型 ≤ 150 KB，超過即失敗（數字依前端審查建議，階段 1 實測後可調，調整時更新本段）
- **測試後門的部署前檢查**：CI 部署前確認 `wrangler.toml` 的 `[env.staging]`、`[env.production]` 沒有 `AUTH_MODE` 與 `APP_ENV="local"`、都有 ratelimit binding，且前端 artifact `apps/web/dist` 內找不到專用標記字串 `__DEV_ONLY_MARKER__`（標記只放在前端的 `liff.mock` 與前端開發登入程式；後端開發登入以 `APP_ENV` 在執行時擋下，不放標記；開發登入的 Zod schema 放在只有後端用的模組）；`AUTH_MODE=dev` 另要求請求網址的 hostname 為 `localhost`／`127.0.0.1`（不比對埠號；Vitest `app.request` 用 `http://localhost/...`）
- 部署流程（GitHub Actions，依 GitHub Environment `staging`／`production`）：測試通過 → `drizzle-kit migrate`（`DATABASE_URL` ＝ 該環境的 `DATABASE_URL_DIRECT`，非 pooler）→ 以同一 owner 連線重跑 `scripts/sql/` 全部授權檔（可重複執行、只對已存在的表授權（`to_regclass` 判斷）、角色不存在就跳過（`pg_roles` 判斷；staging 只需建 `app_rw`）；檔內無密碼）→ 以 `has_table_privilege` 確認 `app_rw` 對 `public` 每張表都有權限，缺一張就讓部署失敗 → deploy job 下載 build job 的 artifact，執行 `wrangler deploy <bundle 入口> --no-bundle --env <env>`（assets 目錄為 artifact 內的 `web/dist`）；整體順序：build job（無 Environment）→ migrate → 授權檔 → deploy
  - **migration 相容規則〔待討論：階段 5 開工前決定〕**（後端審查 6）：先 migrate 再 deploy，中間有一段時間是舊 Worker 跑在新 schema 上，Worker 回滾也會讓舊程式碰到新 schema；drizzle-kit 沒有 down migration。審查建議：① expand／contract：單次部署只做向後相容的變更（加 nullable 或有預設值的欄位、加表、加索引），刪欄位、改名、加 NOT NULL 分兩次部署（優點：部署中與回滾時舊程式都能跑；缺點：破壞性變更要拆成兩個 PR、兩次部署）② 正式 migrate 前先建 Neon branch 當快照（優點：免費、秒級，出錯可切回；缺點：多一步 CI 步驟與 Neon 權限，要查證免費方案的 branch 數量限制）。不採用時的代價：只能靠每日備份與 Neon 短期時間點還原復原，且部署中短時間可能出錯
- 公開 repo 的注意事項：種子資料、fixture、截圖、Playwright trace、CI artifact 不得含真實學員資料；排程 workflow 在 repo 60 天沒有活動時會被 GitHub 停用，workflow 失敗會通知，並每月確認一次排程仍啟用；每週查看 Neon 運算用量（能開用量通知就開）
- 維運 CLI `student:purge <studentId>`（A5.9 刪除請求）：用維運角色 `admin_cli`（2026-12-22 使用者決定：原本的 `purge_cli` 併入 `admin_cli`，兩者都由使用者本人在互動終端機執行、都要人工確認；`scripts/sql/admin-role.sql` 除〈本機 `.env`〉列的授權外，另列 `student:purge` 需要的完整表清單：`students`、`bookings`、`workout_logs`、`log_exercises`、`log_sets`、`body_measurements`、`invites`、`plans`（個人方案）、`group_members`、`auth_sessions`、`line_users` 的 `SELECT`、`DELETE`，`lessons` 的 `SELECT`、`DELETE`（該學員是課堂唯一的人時一併刪除），`coaches` 的 `SELECT`（判斷 LINE 資料是否仍被使用））；有 Google 事件時提示教練手動刪除；列出該學員所屬的學員組，要求改名（學員組名稱常含姓名；`admin_cli` 加 `student_groups` 的 `SELECT (id, coach_id, name)` 與 `UPDATE (name)`）；刪除後把學員 UUID（不含個資）記入維運文件的「已刪除清單」（教練本人刪除時也記錄教練 UUID），刪除前列出筆數並要求互動確認
- 清除未核准且 90 天未登入的 `line_users`（A5.9）：主 repo 另一個每日排程 workflow，使用不需核准的 GitHub Environment `production-maintenance` 的 `MAINT_DATABASE_URL`（最小權限角色：對 `line_users`、`login_tickets`、`oauth_states` 有 `SELECT`、`DELETE`，對 `coaches(line_user_ref)`、`students(line_user_ref)` 有欄位層級 `SELECT`；同一排程也刪除過期的 `login_tickets`、`oauth_states`、`auth_sessions`（`maint` 加 `auth_sessions` 的 `SELECT`、`DELETE`）；公開 repo 的 workflow log 只能印筆數，不得印出 LINE userId 或任何資料列；階段 5 驗收實際跑一次；授權寫在 `scripts/sql/maint-role.sql`，階段 5 手動執行一次）執行（維運工作，不屬 A3 的 App 功能）；`BACKUP_DATABASE_URL` 使用唯讀角色（授權：`public` 與 `drizzle` 兩個 schema 的 `USAGE`、`GRANT SELECT ON ALL TABLES` 與 `ALL SEQUENCES`，並以 migration 角色對兩個 schema 設 `ALTER DEFAULT PRIVILEGES … GRANT SELECT`，新表也能備份；寫在 `scripts/sql/backup-role.sql`，階段 5 在第一次 migrate 之後手動執行一次，不放進 drizzle migration）；`scripts/sql/*.sql` 只能有 GRANT、`ALTER DEFAULT PRIVILEGES` 與判斷表或角色是否存在的 `DO` 條件區塊；禁止 `CREATE ROLE`、`ALTER ROLE`、`PASSWORD` 與角色對角色的 `GRANT <角色> TO`（CI 以 grep 檢查；授權步驟後再查 `pg_auth_members`，任何角色屬於 `neon_superuser` 或其他角色就讓部署失敗）；角色本身在 Neon SQL Editor 以 `CREATE ROLE … LOGIN PASSWORD …` 建立（密碼當場輸入，不寫進 repo；**不可用主控台／CLI／API 建立**，那樣會自動加入 `neon_superuser`，失去權限限制）；階段 5 完成條件含驗證：查 `pg_auth_members` 確認 `app_rw`、備份、清除、`admin_cli` 四個角色都不屬於 `neon_superuser`，並各試一次超出權限的寫入必須失敗；另以各角色對 staging 的假資料實際跑一次正常流程必須成功（`admin_cli` 跑 `coach:approve`／`coach:revoke`／`student:purge`、`maint` 跑每日清除）
- 冷啟動後的第一個請求可能遇到暫時性錯誤：前端對 GET 與冪等請求遇 5xx 自動重試一次；階段 5 測「閒置超過 5 分鐘後的第一個請求」
- HTTPS：平台預設提供
- 同網域：前端與 `/api/*` 由同一個 Worker 提供，不需要 CORS；token 放 `Authorization` header，不用 cookie
- Placement Hints 是否適用免費方案未見官方說明：階段 5 以回應 header `cf-placement` 確認在新加坡執行；不行時退回 Smart Placement 並重新評估 0.2 秒目標
- 設定方式：程式從 `c.env` 讀取（不是 `process.env`）；`wrangler types` 產生 `Env` 型別；`[env.staging]`、`[env.production]` 不繼承 `vars` 與 binding，兩者都要在每個環境各寫一次（hyperdrive 各用自己的 id）；`wrangler secret put` 要加 `--env`；開 `[observability] enabled = true`
| 放在哪 | 值 |
|---|---|
| Worker `vars`（wrangler.toml） | `GOOGLE_OAUTH_BASE`、`GOOGLE_API_BASE`、`LINE_API_BASE`（預設正式網址；只有 `APP_ENV=local` 允許覆寫，供測試指向假服務；`AUTH_MODE=line` 的 ID token 驗證以假 LINE 做整合測試：有效、過期、channel 不符）、`APP_ENV`（`staging`／`production`）、`LINE_LOGIN_CHANNEL_ID`、`GOOGLE_CLIENT_ID`、`GOOGLE_REDIRECT_URI`、`SESSION_TTL_DAYS`（預設 30）、`MIN_CLIENT_BUILD`（可不設，見 B8〈新版本〉） |
| Worker secret（`wrangler secret put`） | `GOOGLE_CLIENT_SECRET`、`TOKEN_ENC_KEY`（32 bytes，base64）、`TOKEN_ENC_KEY_PREV`（輪替期間的舊金鑰，平時空）、`HEALTH_TOKEN`、`TOKEN_MAC_KEY`、`BLOCKED_LINE_SUBS`（平時空；LINE sub 的 SHA-256 小寫 hex，多筆以逗號分隔）、`SENTRY_DSN` |
| Worker binding | `HYPERDRIVE`（來源用專用角色 `app_rw`：`scripts/sql/app-rw-role.sql` 只授權 `public` schema 的 SELECT／INSERT／UPDATE／DELETE（含 sequences），並設 `ALTER DEFAULT PRIVILEGES FOR ROLE <migration 角色> IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw`，不給 `drizzle` schema、不能改 schema；migration 仍由 CI 用 owner 角色執行） |
| Worker 本機變數檔（`apps/api/`；**不使用 `.dev.vars`**，因為它存在時 wrangler 會略過其他變數檔；`.gitignore` 加 `.dev.vars`，CLAUDE.md 寫明不得建立） | `.env.dev`：開發用（由 `.env.dev.example` 複製，不 commit）；`.env.e2e`：e2e 與 CI 用，全部測試值（`APP_ENV=local`、`AUTH_MODE=dev`、`GOOGLE_*_BASE` 指向假 Google、`GOOGLE_REDIRECT_URI=http://localhost:5174/api/google/callback`、測試用 `TOKEN_ENC_KEY`），commit，至少含 `VARS_PROFILE=e2e`、`TOKEN_MAC_KEY`、`HEALTH_TOKEN`、`LINE_LOGIN_CHANNEL_ID` 的測試值（Vitest 呼叫 `app.request` 傳入的 env 同一份）；`.env.tunnel`：真機用（`AUTH_MODE=line`、本地 LINE channel），不 commit，範本 `.env.tunnel.example` commit；`wrangler dev` 一律以 `--env-file` 指定其中一份；healthz 在 local 時回傳 `authMode` 與 `varsProfile`（`VARS_PROFILE=dev\|e2e\|tunnel`，寫在各檔），Playwright `globalSetup` 確認為 `e2e`、`pnpm tunnel` 確認為 `tunnel` 且 `authMode=line`，否則中止；階段 0 鎖定 wrangler 版本並實測 `--env-file` 生效 |
| `.env.dev` 內容 | `APP_ENV=local`、`AUTH_MODE=dev`（`APP_ENV` 不是 `local` 時一律拒絕請求）及上面各值的本機版 |
| 本機 `.env`（Node 腳本：drizzle-kit、seed、CLI、Playwright 重設資料庫） | `DATABASE_URL=postgres://…@localhost:5432/coach`（本地）、`DATABASE_URL_E2E`（`coach_e2e`，Playwright 專用）、`DATABASE_URL_DIRECT_STAGING`（不放 repo 內，改放 repo 外的 `~/.config/coach/remote.env`，只有 `with-db --env staging` 讀它）；正式環境本機**不存放任何連線字串**：migration 只由 CI 執行，`coach:approve`／`coach:revoke`／`sessions:revoke` 用專用角色 `admin_cli`（只對 `coaches` 有 `SELECT`、`INSERT`、`UPDATE`，對 `line_users` 有 `SELECT`，對 `auth_sessions` 有 `SELECT (role, coach_id, line_user_ref)` 與 `DELETE`，對 `google_integrations` 有 `SELECT`、`DELETE`；`coach:revoke` 刪除 `google_integrations` 那一列並提示教練到 Google 帳戶頁自行撤銷；授權寫在 `scripts/sql/admin-role.sql`，建立方式同備份角色），`with-db --env production` 執行時互動輸入 `admin_cli` 連線字串，不寫檔、（根目錄 `.env` 與 `apps/api/.env.dev` 只放本地、非機密的值，AI 可讀，才能跑 dev、with-db、drizzle-kit、Playwright；真正的機密 `LOCAL_LINE_LOGIN_CHANNEL_SECRET` 與本地 Google client secret 放 repo 外的 `~/.config/coach/local-secrets.env`，禁止 AI 讀取，只有使用者本人執行的 `pnpm tunnel` 與階段 8 手動授權會讀它）；不 commit。drizzle.config、seed、CLI 一律只讀 `DATABASE_URL`；本機以包裝腳本 `scripts/with-db.ts --env local\|e2e\|staging\|production -- <指令>` 從上列變數挑一個設成 `DATABASE_URL` 再執行；`with-db --env staging|production`（含 `--env=` 寫法）須在互動終端機輸入環境名稱確認，且 `git status --porcelain` 為空、先 `git fetch origin main`（public repo 不需憑證），要求 `HEAD == origin/main`（否則中止，避免用未審查的程式拿正式憑證）；使用者在 GitHub 合併後，於 WSL 執行 `git fetch origin && git reset --hard origin/main` 對齊（`process.stdin.isTTY` 為假就中止，防止用管線繞過）；`remote.env` 的 staging 連線字串等到階段 5 才填；seed 與 reset 都必須有明確的 `DB_ENV`（由 `with-db` 或 CI 設定），沒有或不在允許清單就拒絕；`db:seed` 遇到 `DB_ENV=production` 一律拒絕；`db:reset`（TRUNCATE）只允許 `DB_ENV` 為 `local`、`e2e`、`test`，且連線的資料庫名稱必須是 `coach`／`coach_e2e`／`coach_test`／`test_*`、主機為 localhost 或 CI service container，否則拒絕；CI 直接把 GitHub Environment 的 `DATABASE_URL_DIRECT` 設成 `DATABASE_URL` |
| 前端建置變數（Vite，建置時寫死，各模式分開：`.env.development`（本地 dev server：`VITE_APP_ENV=local`、`VITE_AUTH_MODE=dev`、本地 `VITE_LIFF_ID`，commit）、`.env.e2e`（`VITE_APP_ENV=local`、`VITE_AUTH_MODE=dev`，commit）、`.env.tunnel`（`VITE_APP_ENV=local`、`VITE_AUTH_MODE=line`、本地 `VITE_LIFF_ID`，只有公開值，commit）、`.env.staging`、`.env.production`；後兩者寫出全部 `VITE_*`（含 `VITE_AUTH_MODE=line`）並 commit，只放公開值；不使用 `.env.local`（Vite 每個模式都會讀它）；`vite.config` 檢查：`VITE_APP_ENV` 不是 `local` 卻設 `VITE_AUTH_MODE=dev`，或 mode 為 `staging`／`production` 而 `VITE_APP_ENV` 不同，都建置失敗） | `VITE_APP_ENV`、`VITE_AUTH_MODE`（只有 local 可設 `dev`）、`VITE_LIFF_ID`、`VITE_SENTRY_DSN`；API 一律相對路徑 `/api`，不設 base URL |
| 主 repo（**public**，使用者決定：免費方案只有 public repo 能用 Environments 與部署核准；階段 5 前再查證 GitHub 當時方案）GitHub Environments `staging`、`production`（各自一份） | `DATABASE_URL_DIRECT`（只供 migration 與授權檔）、`HEALTH_TOKEN`（部署檢查用）、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`；`production` 只允許 `main` 分支並要求手動核准；備份只對 production（備份 repo）、每日清除用 `production-maintenance`；staging 不備份；跑測試的 job 不掛任何 Environment，只有 migrate、deploy 的 job 才掛；`production-maintenance` 也限定只能從 `main` 使用；workflow 禁用 `pull_request_target` |
| 備份 repo GitHub Secrets | `BACKUP_DATABASE_URL`（Neon 直連字串，唯讀角色）、`BACKUP_AGE_RECIPIENT`（age 公鑰；私鑰只存密碼管理器，CI 解不開） |

## B4. 登入與授權
```mermaid
sequenceDiagram
  participant U as LIFF 前端
  participant L as LINE
  participant A as API
  participant D as DB
  U->>L: liff.init() / liff.login()
  U->>L: liff.getIDToken()
  U->>A: POST /api/auth/line {idToken, inviteToken?}
  A->>L: POST /oauth2/v2.1/verify (id_token, client_id)
  L-->>A: sub, name, picture
  opt 帶邀請碼
    A->>D: 同一交易鎖定邀請與學員、依序檢查，全部通過才核銷並綁定（任一失敗整筆回滾）
  end
  A->>D: 查此 sub 的身分（已核准教練、已綁定學員）
  alt 只有一個可用身分，或已記住的身分仍可用（且未帶 forceSelect）
    A->>D: 重新核對該身分、建 auth_session、更新 last_identity_type/id
    A-->>U: {sessionToken, role, identity, inviteResult?}
  else 多個身分且沒有可用的記住身分、帶 forceSelect:true，或沒有可用身分
    A-->>U: {identities[], lastIdentity, loginTicket?, blocked?, inviteResult?}
    U->>A: POST /api/auth/select {loginTicket, identity}（使用者選擇後送出）
    A->>D: 核銷 login_ticket、建 auth_session、更新 last_identity_type/id
    A-->>U: {sessionToken, role}
  end
```
- **直接回 session**（2026-12-22 使用者決定，省掉一次 `/auth/select` 往返）：只有一個可用身分、或 `line_users.last_identity_*` 記住的身分仍可用，且沒有帶 `forceSelect:true` 時，`POST /auth/line` 在同一交易內以與 `/auth/select` 相同的條件重新核對該身分（見下方〈`/auth/select` 不信任 client 的 identity〉），通過才建 session 並直接回傳 `sessionToken`；記住的身分已失效（例如學員已停用）時，依剩下的可用身分決定（2026-12-23 使用者決定）：剛好一個 → 直接回該身分的 session；多個 → 回選擇清單；沒有 → 依〈登入結果的畫面判斷〉處理；沒有可用身分時不發 login ticket
- **登入結果的畫面判斷**（依序）：帶邀請碼且 `inviteResult` 為錯誤、又沒有可用身分 → 連結失效（顯示原因）；`blocked: 'student_disabled'`（此 LINE 沒有可用身分，但有被停用的學員身分；同時有已取消資格的教練身分也算）→「帳號已停用，請聯絡教練」，不顯示識別碼；`identities` 空 → 未核准（顯示識別碼）；`inviteResult` 是錯誤但仍有可用身分 → 先以提示顯示失效原因，再選身分或自動進入；否則選身分或自動進入（回應已含 `sessionToken` 時直接進入）
- **身分**：`identities` 含 `{type:'coach', coachId}`、多筆 `{type:'student', studentId, coachName}`；上次選擇存在伺服器 `line_users.last_identity_*`；介面可切換身分（重新呼叫 `/auth/line` 並帶 `forceSelect:true`；`/auth/select` 成功後，由前端用舊 token 呼叫 `/auth/logout` 撤銷舊 session，失敗不影響切換，2026-12-23 使用者決定）；ID token 過期（2026-12-24 使用者決定）：呼叫 `/auth/line` 前（含自動重新登入、切換身分）先看 `liff.getDecodedIDToken().exp`，已過期才 `liff.logout()` 後 `liff.login({ redirectUri })`，每個分頁 session 最多一次（以 sessionStorage 記錄，成功登入後清除；無法記錄時不自動轉址），再失敗顯示錯誤頁；未過期卻回 401（例如被封鎖）直接顯示錯誤頁，不重新登入；前端 session token 存 localStorage
- **教練核准**：`coaches.status`（`approved`／`revoked`），管理者用 CLI `pnpm coach:approve <lineUserId>`、`coach:revoke`；未核准者登入時回傳其 LINE userId 供畫面顯示（`/auth/line` 只在 `identities` 為空且不是 `blocked` 時回傳 `lineUserId`）
- **Session**：隨機 32 bytes＋HMAC 簽章（Worker secret `TOKEN_MAC_KEY`），Worker 先驗 HMAC，不符直接 401、不查資料庫（防止偽造 token 讓 Neon 一直醒著耗光運算額度）；資料庫只存 SHA-256；30 天滑動延長（距上次更新超過 1 天才更新 `last_seen_at`、`expires_at`，省一次資料庫來回）；絕對上限：建立後 90 天必須重新登入；App 啟動時比對：`/me` 回傳 `lineSubHash`（LINE sub 的 SHA-256，小寫 hex；學員身分不回傳 `lineUserId`，教練身分另回傳 `lineUserId` 供「更多」顯示識別碼），前端以 `liff.getDecodedIDToken().sub` 算同樣的雜湊比對，不一致就清除 session；`!liff.isInClient()`（外部瀏覽器）時 token 改存 sessionStorage；登出或切換身分時，前端清除 localStorage token、TanStack Query 快取與 IndexedDB 中已同步的資料（有未同步資料時先提示）
- **loginTicket**：隨機 32 bytes＋HMAC（同 session，先驗簽章再查資料庫），存 `login_tickets`（只存雜湊，2 分鐘），以條件式 UPDATE 核銷（單次使用）；不可存在記憶體；`/auth/select` 回 401（逾時或已用過）時，前端保留原本的 session，帶 `forceSelect:true` 重新取得清單，並提示「登入已逾時，請再選一次」（2026-12-24 使用者決定）
- **`/auth/select` 不信任 client 的 identity**：同一交易內以 ticket 的 `line_user_ref` 重新查詢可用身分（教練須 `coaches.line_user_ref = ticket.line_user_ref AND status='approved'`；學員須 `students.line_user_ref = ticket.line_user_ref AND status='active'`），送來的 identity 不在結果內 → 403 `FORBIDDEN_ROLE`，ticket 仍視為已核銷；`/auth/line` 直接回 session（只有一個身分或已記住身分）時也走同一檢查
- LINE 大頭貼：LIFF 登入要求 `profile` scope；ID token 的 `picture` 存到 `line_users.picture_url`，每次登入更新（網址可能變動）；教練端學員 API 回傳 `avatarUrl`（解除綁定後為 null）；學員端 API 不回傳 `avatarUrl`、`lineUserId`；圖片載入失敗時前端改顯示姓名第一個字
- LINE 識別碼只在兩處顯示：未核准者登入畫面（供申請成為教練）、教練端「更多」；學員端不顯示
- **每次請求檢查**：session 有效；教練 `status=approved`；學員 `status=active` 且 `students.line_user_ref` 仍等於 session 的 `line_user_ref`。教練被取消資格時，其學員的 session 仍有效（唯讀，學員端本來就沒有寫入功能）
- **開發登入（`AUTH_MODE=dev`，只在 `APP_ENV=local`）**：只取代「驗證 LINE ID Token」這一步：`POST /api/auth/line` 接受 `{ devUser: { sub, name, picture? }, inviteToken? }` 取代 `idToken`；之後 login ticket、`/auth/select`、session 與每次請求的檢查完全照正式流程。前端在 `VITE_AUTH_MODE=dev` 時以 Vite alias 把 `@line/liff` 換成 `apps/web/src/lib/liff.mock.ts`（實作 `init`、`isLoggedIn`、`login`、`getIDToken`、`getDecodedIDToken`（回傳 `{ sub, name, picture }`，取自 devUser）、`openWindow`、`isInClient`、`shareTargetPicker`；保留網址上的 `?invite=`），測試身分讀 `localStorage.devUser`
- **伺服器時間**：後端一律用 middleware 產生的 `c.var.now`，SQL 不直接呼叫 `now()`，改以參數帶入；只在 `APP_ENV=local` 且 `VARS_PROFILE` 不是 `tunnel` 時接受 header `X-Dev-Now`（其他情況一律忽略；此條件只寫在這裡），供測試控制時間；前端 API client 在 `VITE_APP_ENV=local` 時每次請求帶 `X-Dev-Now: new Date().toISOString()`（受 Playwright `page.clock` 控制）；直接開網址的請求（`/api/google/start`、`/api/google/callback` 等轉址與彈出視窗）不經 API client，e2e 以 `context.route('**/api/**')` 補上同一時間（`E2E_NOW` ＋ 自 `page.clock.install` 起經過的時間），這是這類請求在測試中唯一的時間來源；前端日期計算一律明確指定 `Asia/Taipei`
- **預設拒絕**：除 `/auth/*`、`/google/start`、`/google/callback`、`/healthz` 外，所有路由都要 session；前端的隱私說明頁（`/privacy`，邀請訊息附 `https://liff.line.me/{VITE_LIFF_ID}/privacy`）在登入流程之前放行：仍先 `liff.init()`（深連結經 `liff.state` 轉址），但不呼叫 `/auth/line`
- **角色授權**：路由分 `/api/coach/*`、`/api/student/*`，各有 middleware 檢查 role，不符 → 403；middleware 設 `ctx.auth = {role, coachId, studentId?}`
- **多租戶**：
  - 所有業務表有 `coach_id`；一律取自 `ctx.auth.coachId`，不接受 request 帶入
  - repository 函式第一個參數固定是 `coachId`
  - 子表用複合外鍵 `(coach_id, parent_id) → parent(coach_id, id)`，資料庫層防跨教練引用
  - upsert：先以 id 查詢，已存在但 coach_id 不同 → 404；同教練則依 B6〈紀錄寫入與衝突〉；外鍵違反（23503）一律轉 404，不回 500
  - 全域錯誤對應（23503 → 404、23505 → 409 `CONFLICT`，見 `04-api-spec.md`〈B6. 業務規則的實作〉〈並發〉）只是兜底：`POST /auth/line` 的邀請綁定與 `POST /coach/sync` 在交易內自行攔截 23505／23503，轉成業務結果（綁定撞到 `UQ(coach_id, line_user_ref)` → 200＋`inviteResult: LINE_ALREADY_BOUND`；sync 逐筆結果見 B8〈逐筆結果〉），不讓整個請求變成 409／404
  - 跨租戶一律 404；學員端只用 `ctx.auth.studentId` 查，並依 A2 過濾欄位
- **邀請**：32 bytes 隨機 token，只存 SHA-256（所以完整連結只在剛產生時回傳一次，之後要傳送須重新產生）；連結由前端組成：dev 模式 `location.origin/?invite=`，其他 `https://liff.line.me/{VITE_LIFF_ID}?invite=`；「傳送」用 `liff.shareTargetPicker`（見〈開發登入〉的 mock 方法清單）；核銷（依 `02-business-rules.md`〈A5.8 邀請〉）：同一交易先 `SELECT … FROM invites WHERE token_hash=$hash FOR UPDATE` 鎖邀請、再 `SELECT … FROM students … FOR UPDATE` 鎖該學員，依序檢查：此 LINE 已綁定該學員 → `already_bound`（忽略邀請錯誤）；邀請有效（未使用、未撤銷、`expires_at>$now`）→ 學員啟用中 → 學員未被其他 LINE 綁定 → 此 LINE 未綁定同教練的其他學員；全部通過才 `UPDATE invites SET used_at=$now WHERE id=$id AND used_at IS NULL AND revoked_at IS NULL AND expires_at>$now`（條件式 UPDATE 兜底）並綁定學員；任一檢查失敗就回滾整筆交易，邀請保持可用（邀請本身失效的情況除外），回應附對應的 `inviteResult` 錯誤碼（`$now` 取自 `c.var.now`）；每位學員最多一筆有效邀請；連結 `?invite=<token>` 經 `liff.login` 轉址由 `liff.state` 保留；此 LINE 帳號已綁定該學員時，忽略一切邀請錯誤（已用、過期、撤銷），照常登入；回應附 `inviteResult`（`bound`／`already_bound`／錯誤碼），有綁定時自動進入該學員身分並記住；網址清除順序：① 啟動時從 `location.search` 與解碼後的 `liff.state` 讀出 `invite`，只存在記憶體（不寫 localStorage／sessionStorage）② 等 `liff.init` 完成（LIFF 轉址期間不改網址，避免破壞 `liff.state` 轉址與 `/privacy` 深連結）③ 一次 `history.replaceState` 清掉 `invite` 與 `liff.state`；Sentry 一律去掉所有 URL 的 query string 與 fragment（見 B10）

## B8. 斷線同步〔草案：mutation 格式與 `/coach/sync` 於階段 4 確認；outbox 於階段 6 確認〕
- **2026-12-22 設計審查後已決定（不再是草案）**：〈分層〉、〈版本〉、〈新版本〉、`client_updated_at` 上限（B6〈紀錄寫入與衝突〉）、〈合併與計數〉、不使用 `processed_mutations`（〈冪等〉）；其餘細節仍於階段 4／6 與使用者確認
- **分層**：紀錄頁（含團課紀錄）畫面只讀寫「本機 store」→ 每次修改寫進「outbox 介面」→「傳送器」送 `POST /coach/sync`。階段 4 就照這個分層寫：store 與 outbox 先存在記憶體、傳送器 debounce 後直接送出（重新整理或關閉 App 時未送出的修改會遺失）；階段 6 只把 store 與 outbox 換成 Dexie（IndexedDB）持久化，並加上傳排程、退避與離線提示，不改紀錄頁畫面。**階段 6 完成前不開始正式使用**（見 `06-tasks.md`〈P1. 開發階段〉）
- **本機資料**：開紀錄頁時 `GET /coach/bookings/:id/log` 的內容加上 `GET /coach/library` 存進本機 store；之後編輯直接改本機狀態再渲染（< 50ms）；本堂紀錄只讀本機 store，其他頁只讀 TanStack Query（見〈前端資料來源與快取〉）
- **Dexie schema**：從第一版就以 `db.version(1).stores(...)` 定義全部 store；之後只新增版本與 store、不改既有版本的定義；每次升版附 `fake-indexeddb` 升級測試
- **outbox**：每個操作一筆 mutation `{mutationId, v, coachId, type, payload, dependsOn, clientUpdatedAt, createdAt}`；type：`upsertLog`、`deleteLog`、`upsertLogExercise`、`deleteLogExercise`、`upsertSet`、`deleteSet`、`reorder`、`createExercise`；`deleteLog {bookingId}` ＝清空備註並軟刪其下所有動作（同 `03-data-model.md`〈B5. 資料模型〉workout_logs 的「刪除紀錄」）；實體 ID 前端產生，log 的 ID 就是 booking_id；`coachId` 與目前登入身分不符時暫停
- **依賴**：`dependsOn` ＝ payload 引用、且還在 outbox 裡未確認的實體 id（`createExercise` → 引用它的 `upsertLogExercise`；`upsertLogExercise` → 其下 `upsertSet`；workout_logs 由伺服器在寫入第一個子實體時自動 upsert（B6〈紀錄寫入與衝突〉），不算依賴）；依 outbox 順序上傳；某筆 `rejected`／`dropped` 時，依賴它的 mutation 不送出、一併標示
- **reorder**：只用於動作順序，payload `{bookingId, orderedIds[]}`（log_exercise id）；衝突比較以每個 log_exercise 為單位：伺服器對 `orderedIds` 裡每個 log_exercise 各自用 mutation 的 `clientUpdatedAt` 與該 log_exercise 的 `client_updated_at` 比較（規則同 B6〈紀錄寫入與衝突〉），勝出的才更新 `sort_order` 與 `client_updated_at`；不屬於該 booking 或已刪除的 id 視為 `dropped`；回應附每個 id 的結果
- **合併與計數**（2026-12-22 使用者決定）：outbox 對同一實體還沒送出的 upsert 合併成一筆（只保留最後狀態，`clientUpdatedAt` 取最後一次修改）；upsert 之後又刪除 → 只留刪除（該實體從沒送出過時兩筆都移除）；「待同步 N 筆」＝outbox 中不重複的**實體數**（同一組連按 ± 算 1 筆；`07-test-plan.md`〈A7. 驗收條件（原規格範例）〉C7「新增 3 組」＝3 筆）
- **上傳**：線上與斷線走同一個傳送器：修改後 debounce 300ms 再送（連按 ± 只送合併後的最後狀態，避免超過 B3〈速率限制〉每 session 每分鐘 120 次）；階段 6 起另在 App 啟動時（任何頁面）、`online` 事件、回到前景、每 15 秒重試；依序批次送 `POST /coach/sync`（每批 ≤ 50 筆）；伺服器逐筆驗證、每筆一個交易（單筆格式不符只讓該筆 `rejected`，不讓整批 400）
- **版本**（2026-12-22 使用者決定）：mutation 帶 `v`（sync payload 格式版本，整數，從 1 開始）；sync payload 只做向後相容的變更，格式要改時 `v+1`；伺服器接受目前版與前一版（前一版在伺服器轉成目前格式），更舊 → 該筆 `rejected`（`MUTATION_VERSION_UNSUPPORTED`）；被拒的 mutation 保留在本機、不自動捨棄，新版前端載入後以 `packages/shared` 的轉換函式把本機舊版 mutation 升到目前版本再送（轉換函式附單元測試）
- **新版本**（部署版本落差；2026-12-22 使用者決定）：建置時寫入 build id（建置時間 UTC `YYYYMMDDHHmmss`＋commit 短 SHA）；API 每個回應帶 header `X-Build-Id`（伺服器的 build id）；`GET /me` 回傳 `minClientBuild`（最低支援的前端建置時間，`YYYYMMDDHHmmss`；取自 Worker var `MIN_CLIENT_BUILD`，未設定時回 `null`，代表不限制）。前端 build id 與 `X-Build-Id` 不同時，在安全時機重新載入：outbox 已清空、沒有開啟中的對話框或數字鍵盤，或下次回到前景時；前端比 `minClientBuild` 舊時，先送完 outbox（送不出的保留在本機）再重新載入；同一個 build id 最多自動重載 1 次（記在 sessionStorage），避免迴圈
- **chunk 載入失敗**：全域攔截 `vite:preloadError` 與動態 import 失敗 → 重新載入一次（同上，以 sessionStorage 防迴圈），仍失敗顯示錯誤頁；階段 5 驗證缺檔 `.js` 的實際回應（`not_found_handling = "single-page-application"` 可能回 index.html）
- **冪等**（2026-12-22 使用者決定：不使用 `processed_mutations`）：所有 mutation 都是依實體 id 的 upsert 或軟刪，本身冪等，重送得到相同結果（較舊的寫入照樣回 `ignored` 並附伺服器目前的實體）；upsert 的 `DO UPDATE SET` 不含父鍵（`booking_id`、`log_exercise_id`），父鍵與既有不同 → `dropped`；mutation 內的 `coachId` 只供前端暫停判斷，伺服器一律用 `ctx.auth.coachId`；upsert 用 `ON CONFLICT (id) DO UPDATE`（含 coach_id 條件）；刪除為軟刪，不存在也算成功；收到 ack 才移出佇列
- **逐筆結果**：`POST /coach/sync` 回 200，每筆 `{mutationId, result, entity?, code?}`（列舉寫在 `04-api-spec.md`〈錯誤碼〉`syncResult`）：`applied`；`ignored`（較舊的寫入，附伺服器目前的實體，前端以它覆蓋本機，並以提示列告知「這筆修改已被較新的修改取代」）；`dropped`（實體或父實體已刪除、父鍵與既有不同、引用的父實體不存在（23503）；前端移除本機資料並提示）；`rejected`（附 `code`：`VALIDATION_ERROR`、`NOT_FOUND`（他教練的 id）、`CONFLICT`（23505）、`MUTATION_VERSION_UNSUPPORTED`；前端標失敗並顯示，由教練決定是否捨棄，不自動捨棄）。這些都在交易內攔截，不走全域錯誤對應（見 B4〈多租戶〉）
- **衝突**：依 B6〈紀錄寫入與衝突〉（含 `client_updated_at` 上限）
- **失敗**：網路錯誤／5xx／429 → 指數退避重試；401 → 依 B10 重新登入後續傳；整批請求被拒（400、413）→ 該批全部標失敗、不自動捨棄；逐筆失敗見〈逐筆結果〉
- **需要網路的操作**（完成課程、撤銷等）：送出前須先清空該堂 outbox，否則提示「尚有 N 筆未同步」並停用按鈕
- **風險**：LINE 內建瀏覽器的 IndexedDB 支援未確認，階段 1 驗證；不可用時改記憶體佇列＋離開頁面前提醒
- **前端資料來源與快取**：本堂紀錄只讀本機 store；其他資料只讀 TanStack Query。query key 一律以身分為前綴（教練端 `['coach', coachId, …]`、學員端 `['student', studentId, …]`），切換身分或登出時清除整個 QueryClient 快取（見 B4〈Session〉）。寫入成功後依下表讓相關 query 失效（invalidate）或直接更新（setQueryData）；新增端點時一併補表

| 操作 | 失效或更新的 query |
|---|---|
| sync ack（紀錄類 mutation） | 該學員的紀錄列表與「上一份紀錄」、團課整堂紀錄（`/coach/lessons/:id/logs`）、該學員的 progress；`createExercise` 另讓 `/coach/library` 失效 |
| 預約狀態、加入／移除學員、請假扣堂、override、改扣法（回應附 `lesson.version`、`effectiveSharedCharge`、堂數池餘額） | 以回應直接更新課堂詳細；讓今日、課表區間、學員列表（remaining、debt）、相關學員與學員組的 balance、學員詳細概況失效 |
| 建立／修改課堂、預約下一堂「建立」 | 今日、課表區間、課堂詳細、相關學員詳細概況（下次上課） |
| 方案新增／修改／刪除 | 相關學員或學員組的 balance 與方案列表、學員列表、學員組詳細、今日 |
| 學員新增／修改／停用／啟用、邀請、解除綁定 | 學員列表、該學員詳細 |
| 學員組新增／修改／組員／封存 | 學員組列表與詳細、學員列表 |
| 動作模式、動作、身體數據項目 | `/coach/library` |
| 身體數據新增／修改／刪除 | 該學員的身體數據與圖表 |
| 設定 | 設定 |

## B9. Google Calendar〔草案：已做可行性研究（2026-12-20），結論「有條件可行」；階段 8 開始時再確認〕
- **授權**：Google 封鎖 LINE 內建瀏覽器登入（403 `disallowed_useragent`），改用 `liff.openWindow({ external: true })` 開自己網域的 `/google/start`，再轉 Google；Authorization Code（client_secret）＋PKCE（S256），`access_type=offline&prompt=consent`；`state` ＝ 後端簽發的一次性 nonce（存 `oauth_states`，10 分鐘），用來對應教練（外部瀏覽器沒有 LIFF 登入狀態）；完成頁顯示「完成，請回到 LINE」＋ `https://liff.line.me/{liffId}` 按鈕（官方不保證能自動回到 LINE）；LIFF 回到前景時重新查詢連結狀態；授權後檢查實際取得的 scope，缺的功能停用
- **Scope**：`calendar.events.owned`（寫入主日曆的最小權限）＋`calendar.freebusy`（只看忙碌時段；`calendar.events` 不能呼叫 freeBusy）；敏感等級以 Cloud Console「Data Access」標示為準
- **Google Cloud 專案**：v1 用 **Personal mode**，由教練本人 Google 帳號建立（免審核、無警告、無 7 天過期、無 100 人上限；但只有該帳號能授權，之後不能改成 External）；多位教練時另開 External 專案並送敏感權限審查
- **寫入主日曆**（使用者決定）：只寫單次、有時間的事件，`timeZone=Asia/Taipei`；以 `extendedProperties.private.lessonId` 標記，只動有此標記的事件，絕不動教練其他行程；事件說明加「此事件由 App 管理，請在 App 修改」
- **事件 ID**：預設由 lesson.id 轉 base32hex（冪等重試）；實際 ID 存 `lessons.google_event_id`（換 ID 時用）
- **取消／撤銷**：全員取消 → `status=cancelled`（不真的刪除）；撤銷 → patch 回 `confirmed`，失敗（404／410）時以新 ID 重建並更新 `google_event_id`
- 標題＝學員名以「、」連接（排除已取消），請假者加「（請假）」
- **忙碌時段**：新增／修改課堂選時間時呼叫 freeBusy（`timeZone=Asia/Taipei`），只取時段；可在設定勾選要算忙碌的日曆（預設主日曆）；排除 App 自己的事件（與 App 課堂重疊的時段以 App 課堂顯示）；未連結或失敗時不顯示灰條、不阻擋操作
- **單向同步**（App → Google）：教練在 Google 手動改 App 事件，下次 App 寫入會覆蓋
- **OAuth state**：`oauth_states.nonce` 為隨機值＋HMAC（`/google/start`、callback 先驗簽章，不符直接 400、不查資料庫），資料庫只存 SHA-256；`/google/start` 設 `__Host-` HttpOnly、SameSite=Lax cookie 並把其雜湊存進 `oauth_states`，callback 比對（改成 External 模式前必做；Personal mode 下先做以免遺漏）；callback 以條件式 UPDATE 核銷（`used_at IS NULL AND expires_at > $now`），並重新確認該教練 `approved`；改成 External 模式前，`/google/start` 先顯示「將連結到教練〈名稱〉」確認頁
- **Token**：refresh token 以 AES-256-GCM（WebCrypto）加密存放，每次隨機 96-bit IV、以 `coach_id` 作 AAD，密文前加金鑰版本（`v1:`）；輪替時 Worker 同時接受新舊金鑰解密，讀取時以新金鑰重新加密；access token 只快取在 Worker 記憶體（同一請求內），不寫入資料庫；`coach:revoke` 時刪除該教練的 `google_integrations`（CLI 沒有 `TOKEN_ENC_KEY`，無法呼叫 Google 撤銷，提示教練到 Google 帳戶頁自行撤銷）；`invalid_grant` → status=`revoked`，App 提示「Google 連結已失效，請重新連結」；中斷連線時向 Google 撤銷並刪除 integration，已建事件保留
- **觸發與失敗**：建立課堂、改時間／時長、增減學員、狀態變動；交易 commit 後呼叫（`AbortSignal.timeout(3000)`）；失敗時課堂操作照常成功、`gcal_status=failed`，教練下次開啟 App 時自動重試失敗的課堂（不另設排程，符合 A3「v1 不做」），並可手動 `gcal-sync`；403／429 指數退避
- **Google 寫入時機〔待討論：階段 8 開工前決定〕**（後端審查 15）：上一條沒寫清楚 Google 寫入是回應前同步執行，還是放進 `waitUntil`。選項：① 回應前 `await`（優點：簡單、回應時就知道同步結果；缺點：「完成課程」等操作最多多等 3 秒，再加上 token refresh）② 審查建議：放進 `waitUntil`（優點：操作回應快；缺點：兩個連續操作的 patch 可能亂序、舊狀態蓋掉新狀態，要在送出前重新讀取 lesson 目前狀態（不用交易當下的快照），寫入成功後以 `version` 條件更新 `gcal_status`）。審查另建議：「開啟 App 時自動重試」沿用 `gcal-sync` 的批次版端點；access token 可加密存進 DB 並附到期時間，省掉每次的 token 端點呼叫（可選）
- **配額**：每使用者每分鐘 600 次，一位教練每天約 40 次，遠低於上限；Workers 每請求 CPU 10ms 足夠（等待 I/O 不算），上線後看 Workers Logs 確認
- **開工前教練要準備**：用本人 Google 帳號以 Personal mode 建立專案（https://console.cloud.google.com/auth/overview/personal）→ 啟用 Calendar API → 建立「網頁應用程式」OAuth 用戶端三個：本地（只登記 localhost 回呼）、測試、正式各自一個，正式的 client secret 不出現在開發機 → Data Access 加入兩個 scope → client_id、client_secret 依 B3 變數表設定（`GOOGLE_CLIENT_ID` 為 vars、`GOOGLE_CLIENT_SECRET` 為 secret）；iPhone、Android 實測「開外部瀏覽器授權→回到 LINE」需固定網址，等測試環境部署後再做（〔待討論〕，列為階段 5 之後的任務）；若是 Google Workspace 組織帳號，先確認管理員允許第三方 App
- **待確認**：設為「有空」的全天事件是否算忙碌；刪除後同 ID 能否重建（官方未說明，所以一律用 cancelled）

## B10. 錯誤處理與日誌
- 後端統一拋 `AppError(code, status, details)`，由 error middleware 轉成 B7 格式；未預期錯誤 → 500 附 requestId；資料庫錯誤的全域對應（兜底，例外見 B4〈多租戶〉）：23505 → 409 `CONFLICT`、23503 → 404 `NOT_FOUND`、40P01（deadlock）／40001（serialization failure）→ 整個交易在伺服器自動重試 1 次，仍失敗回 409 `CONFLICT`
- 前端：欄位錯誤顯示在表單；業務錯誤以 toast 顯示 `message`；401 自動重新登入，規則：`/auth/*` 回的 401 不觸發自動重新登入（避免 `BLOCKED_LINE_SUBS`、開發登入被拒時無限迴圈）；重新登入為 single-flight（同時只進行一次，其他收到 401 的請求等待結果後重送）；每個 App 生命週期最多自動重新登入 1 次，再失敗就顯示錯誤頁（「無法登入，請稍後再開啟」），不再自動重試；錯誤頁有「再試一次」按鈕，由使用者按下才重試，沿用記憶體中的邀請碼（2026-12-24 使用者決定）；500 顯示「發生錯誤（代碼 requestId）」；`warnings` 以提示框顯示
- 日誌（每次請求一筆，階段 1 實作，2026-12-23 使用者決定）：`console.log` 輸出單行 JSON，由 Workers Logs 收集（免費方案每天 0.5 GB，保留期限以階段 5 時官方公告為準），即時查看用 `wrangler tail`；欄位 requestId、route、status、durationMs、role、coachId；不記錄 token、ID token、個資內容
- 監控：Sentry 免費方案（前端 `@sentry/react`、後端 `@sentry/cloudflare`（Hono 用官方 Hono middleware，階段 5 依當時 Sentry 文件選定），`sendDefaultPii:false`、過濾 request body）；Cloudflare 儀表板看請求數、錯誤率、CPU 時間；`GET /api/healthz` 在 staging／production 不查 DB（只回 `{ok:true}`），部署檢查用 `GET /api/healthz?db=1` 並帶 `X-Health-Token`（Worker secret `HEALTH_TOKEN`）才查 DB；不接外部定期監測（會讓 Neon 無法休眠）
- Sentry：前後端都不開 Session Replay；`beforeSend`／`beforeSendTransaction`／`beforeBreadcrumb` 去掉所有 URL 的 query string 與 fragment、`Authorization`、`idToken`、`sessionToken`；階段 5 確認 Workers Logs 的 invocation log 是否記錄 `Authorization` 與 `/api/google/callback?code=`，有則遮蔽或關閉 invocation log

## B11. 備份與還原（免費）
- 備份 workflow 放在獨立的**私有** repo `coach-app-backups`（避免公開 artifact，也不受主 repo 活動影響）
- 每日：GitHub Actions 排程，從 PGDG 安裝與 Neon 相同主版本的 `postgresql-client`，以 `BACKUP_DATABASE_URL` 跑 `pg_dump -Fc`，用 `age -r "$BACKUP_AGE_RECIPIENT"`（金鑰對，不用密碼模式：CI 沒有終端機）加密後存成 artifact，保留 30 天
- 每月：當月第一次成功的每日備份，以 `GITHUB_TOKEN` 上傳為同一 repo 的 Release asset，保留 12 個月後刪除（A5.9；不 commit，repo 不會變大）；workflow 支援手動補跑
- 另外有 Neon 免費方案內建的短期時間點還原
- 還原：① 解密直接串流進還原，檔案不落地（見 ③） ② 確認 `app_rw` 與各維運角色存在（Neon 角色整個分支共用：同專案內還原時已存在；新專案則依 B3 在 SQL Editor 建立） ③ `age -d -i <私鑰檔> 備份檔 | pg_restore --no-owner -d "$RESTORE_URL"`（`RESTORE_URL` 必須用 migration（owner）角色，之後 migrate 才不會出現 must be owner） ④ 以 migration 角色執行 `scripts/sql/` 下全部授權檔（`app-rw-role`、`backup-role`、`maint-role`、`admin-role`） ⑤ 依「已刪除清單」重跑 `student:purge`，已刪除的教練依同一清單手動重做刪除（避免已刪資料從備份復活）（表與 schema 已存在才能授權） ⑥ 核對筆數；之後用 `wrangler hyperdrive update <id>` 把正式的來源改到新資料庫，並更新對應 GitHub Environment 的 `DATABASE_URL_DIRECT`、`production-maintenance` 的 `MAINT_DATABASE_URL`、備份 repo 的 `BACKUP_DATABASE_URL`、`admin_cli` 的連線目標（本機不存檔，下次使用時輸入新庫的連線字串）；測試環境不還原，壞了就重建空庫 → migrate → seed；還原演練列為階段 5 完成條件，目標為臨時的 Neon 專案、演練完刪除，禁止還原到本機 Docker；在 Claude Code 沒有執行時進行
- **還原時間目標（RTO）〔待討論：階段 5 開工前決定〕**（後端審查 7）：RPO 已是 24 小時（每日備份）＋Neon 短期時間點還原，RTO 未定。審查建議以「4 小時內恢復」作為還原演練的通過標準（優點：演練有明確及格線；缺點：單人維運時若不在電腦前就做不到，可能要放寬或註明只在可處理的時段）。審查同一條另建議：還原步驟 ⑤ 之後清空 `auth_sessions`、`login_tickets`、`oauth_states`（全體重新登入），避免備份之後才撤銷、停用、解除綁定的 session 復活，並寫進〈事故應變〉（`processed_mutations` 已拿掉，不必再清）
- **事故應變**：額度被耗盡時：以 `BLOCKED_LINE_SUBS` 封鎖該帳號、撤銷其 session；匿名洪水時暫時升級每月 5 美元方案，或在主控台暫時停用 workers.dev 路由；`sessions:revoke --all|--coach <id>|--line-user <id>` 撤銷 session；輪替 `GOOGLE_CLIENT_SECRET`、`TOKEN_ENC_KEY`（依 B9 新舊金鑰並存輪替；疑似外洩時改為全體重新授權 Google）、Neon 各角色密碼（並 `wrangler hyperdrive update`）、Cloudflare token、LINE channel secret、`TOKEN_MAC_KEY`（輪替後全體重新登入）、`HEALTH_TOKEN`；確認個資外洩時依個資法通知當事人（說明外洩事實、已採取的措施、聯絡窗口）
- `TOKEN_ENC_KEY`、age 私鑰另存密碼管理器；`TOKEN_ENC_KEY` 遺失只需重新授權 Google
