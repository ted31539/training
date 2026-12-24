# CLAUDE.md

教練用的 LINE LIFF App：教練管理學員、方案堂數、課堂、訓練紀錄；學員在 LINE 看自己的紀錄與進步。

## 技術棧
pnpm monorepo（`apps/web`、`apps/api`、`packages/shared`）；React + Vite + TypeScript、TanStack Query、`@line/liff`、Recharts、Dexie；Hono on Cloudflare Workers（同一個 Worker 提供 Static Assets）、Hyperdrive、Neon PostgreSQL、Drizzle；Zod；Vitest＋Testcontainers、Playwright。詳見 `05-architecture.md`〈B1. 技術選型〉。

## 常用指令
| 指令 | 用途 |
|---|---|
| `pnpm install` | 安裝 |
| `pnpm dev` | `wrangler dev`＋Vite（本地，`AUTH_MODE=dev`） |
| `pnpm lint` | ESLint＋workflow 規則檢查 |
| `pnpm typecheck` | `wrangler types`＋各套件 `tsc` |
| `pnpm test:unit` | Vitest 單元測試（不需 Docker，sandbox 內可跑） |
| `pnpm test` | Vitest 單元／整合測試（單獨一行執行，sandbox 外） |
| `pnpm exec vitest run <路徑>` | 只跑單一測試檔 |
| `pnpm e2e` | Playwright（單獨一行執行，sandbox 外；`pnpm e2e <spec>` 只跑單一檔） |
| `pnpm check:tests [base]` | 列出 `<base>..HEAD`（預設 `HEAD~1`）被刪除的斷言與新增的 `.skip`／`.only` |
| `pnpm check:acceptance <N>` | 列出階段 ≤ N 但找不到測試的驗收代號 |
| `pnpm db:migrate` | 本地 migration（經 `scripts/with-db.ts`） |
| `pnpm logs` | `wrangler tail` |
| `pnpm types` | `wrangler types` |
| `pnpm tunnel` | 真機 LINE 測試（cloudflared quick tunnel，由使用者執行） |
| `pnpm coach:approve <lineUserId>` | 核准教練 |
| deploy | 只由 CI 執行，不提供本機部署指令 |

## 規範
驗證（2026-12-23 使用者核准）：
- 完成條件、派工與回報格式見 `docs/06-tasks.md`〈P1. 開發階段〉〈每階段完成條件〉〈派工與回報規則〉；回報附指令原始輸出末段與 exit code，沒跑的寫原因
- 業務規則、API 端點、斷線同步先寫失敗測試並單獨 commit（見 `docs/06-tasks.md`〈各階段任務〉〈測試先行〉）
- 不得刪除測試、不得加 `.skip`／`.only`／`.todo`／`.fixme`、不得放寬斷言（例：`toBe(4)` 改 `toBeGreaterThan(0)`）、不得寫死值只為讓測試通過；認為測試錯了就停下來回報原因；經使用者確認的規格變更造成的測試修改，在回報逐條列出並引用改過的 docs 章節
- 測試標題以 `07-test-plan.md`〈各 Must 驗收條件〉的代號開頭（例：`C1-3 …`）
- 實作 commit 不得同時改 `docs/02`、`03`、`04`、`07`；規格修改另外 commit（`docs:` 開頭）並在回報列出
- 改到畫面就要新增或更新 Playwright 測試，完成前跑 `pnpm e2e`

其他：
- 依路由前綴授權
- `coachId` 只取自 `ctx.auth`，repository 第一個參數是 coachId
- 子表用複合外鍵
- 業務規則寫在 `packages/shared/rules` 並附測試
- 時間存 UTC、計算用台北時間
- 錯誤碼只用 `04-api-spec.md`〈錯誤碼〉清單
- 改業務規則先改 docs
- 引用文件寫完整檔名＋標題（例：`02-business-rules.md`〈A5.4 扣堂〉）
- 新增文件與功能編號都接在最後一號，不重新編號
- 標〔草案〕〔待討論〕〔待決定〕的章節，開發前先與使用者確認並更新文件
- 階段 4 結束時停下，主動提出階段 5（部署）的討論

## 不做
- v1 不做的功能
- 不得建立 `apps/api/.dev.vars`
- 不得使用 `drizzle-kit push`／`drop`（schema 只能透過 migration 檔改）
- 凡是 `--env staging\|production` 的指令（migrate、seed、CLI、psql）由使用者本人執行，AI 只提供指令
- 正式資料庫的 migration 與部署只由 CI 執行
- 不得使用 `dangerouslySetInnerHTML`、`innerHTML`、`eval`（ESLint `react/no-danger` 設為 error）
- Worker 產生的 HTML 頁（Google 完成頁）不得反射任何 query 參數
- 新增 B1 未列出的套件前，先說明理由並詢問使用者（防止裝到名稱相似的惡意套件）

## 開發機憑證與權限
- Cloudflare 設定完成後立即 `wrangler logout`，之後維運用 Cloudflare 主控台或使用者當場貼上的短期限定 token
- main 用 ruleset 保護（必須走 PR、禁止 force push、不允許任何人繞過，含管理員）
- AI 只在本機 commit，**不拿任何 GitHub 寫入憑證**（push、開 PR、合併都由使用者本人執行，且只在 AI 碰不到的環境做：Windows 端終端機或 GitHub Desktop（Windows 端憑證只存 Credential Manager／keyring，禁止明文 credential store；Windows 端只用另一份獨立 clone，以 WSL 端 `git bundle create`、Windows 端從 bundle 檔 `git fetch`（不讀 WSL repo 的設定，也不會遇到 dubious ownership）、先看 `git log -p origin/main..HEAD` 再 push；禁止 Windows 的 git 或 GitHub Desktop 直接開 WSL 工作目錄（其 `.git/hooks`、`.git/config` AI 寫得到），不設 `safe.directory=*`）；開發用的 WSL repo 設 `credential.helper=` 為空、remote 不帶憑證；sandbox 禁止讀取 `~/.git-credentials`、`~/.config/gh/**`、`~/.ssh/**`，網路允許清單不放 `github.com`、`api.github.com`；關閉 WSL interop，sandbox denyRead 加 `/mnt/**`，並在 `/etc/wsl.conf` 設 `[automount] enabled=false`；Docker 用 WSL 內的 Docker Engine（不用 Docker Desktop 的 Windows 磁碟共享）；階段 0 完成條件含在 Claude Code 裡 `git push` 到測試分支、`git credential fill`、以 `cat` 與 `docker run -v` 讀取 GitHub token，全部必須失敗；並在 WSL repo 放測試 hook，由使用者在 Windows 端走一次 bundle → fetch → push 流程，確認不會執行它）
- repo 設定關閉「Allow GitHub Actions to create and approve pull requests」（單人 repo 不用 CODEOWNERS：作者無法核准自己的 PR）
- Claude Code 開 sandbox 的 filesystem denyRead（讓 bash 也讀不到憑證），階段 0 完成條件含在 sandbox 下實測 docker、Testcontainers、wrangler dev、Playwright 都能跑
- `.claude/settings.json` 的 `sandbox` 設定：網路允許清單 `registry.npmjs.org`、Playwright 瀏覽器下載網域、`localhost`，允許 docker socket（Linux 以階段 0 實測選定 `allowUnixSockets` 或 `allowAllUnixSockets`），`excludedCommands` 視實測放 `docker`
- 實測不通的指令改在 sandbox 外跑並記錄在 docs/06-tasks.md，這些指令不受 denyRead 保護，因此執行時 `~/.config/coach/` 下的機密檔須為空
- WebKit 系統套件：階段 0 由 AI 裝好 `@playwright/test` 後停下，請使用者在 sandbox 外執行 `pnpm exec playwright install-deps`（需要時會自行要求 sudo 密碼），再繼續
- 注意 Docker 等同可讀整台電腦（`docker run -v`），所以 `remote.env`、`local-secrets.env` 都只在 Claude Code 沒有執行時填入、用完就清空，還原演練與 `with-db --env production` 等正式操作都在 Claude Code 沒有執行時進行
- 專案 `.claude/settings.json`（安全設定）由 AI 在階段 0 起草、使用者逐行核准後才生效
- `.claude/settings.json` 的 `permissions.deny` 加入 `Bash(wrangler deploy*)`、`Bash(wrangler secret*)`、`Bash(*--env production*)`、`Bash(*--env staging*)`，`Bash(gh pr merge*)`、`Bash(git push*main*)`、`Bash(gh api*)`、`Bash(gh workflow*)`、`Bash(gh run*)`、`Bash(gh secret*)`、`Bash(gh variable*)`、`Bash(gh repo*)`、`Bash(pnpm deploy*)`（合併、推上 main、核准部署一律由使用者本人操作），以及讀取 `~/.wrangler/**`、`~/.config/.wrangler/**`、`apps/api/.env.tunnel`、`~/.config/coach/**`（含解密後的備份目錄），避免 AI 讀到憑證
- 根目錄 `.env` 與 `.env.dev` 不在禁止清單（只放非機密值）

## 教學模式
- 實作後端時用 3～5 句說明用到的觀念

## 文件索引與閱讀順序
章節編號沿用原規格（A＝需求、B＝設計、P＝計畫）；文件內出現「B3〈環境〉」這類引用時，依下表找檔案。

| 順序 | 檔案 | 章節 |
|---|---|---|
| 1 | `docs/01-prd.md` | A1～A4、A6 |
| 2 | `docs/02-business-rules.md` | A5 |
| 3 | `docs/08-glossary.md` | 名詞 |
| 4 | `docs/05-architecture.md` | B1～B4、B8～B11 |
| 5 | `docs/03-data-model.md` | B5 |
| 6 | `docs/04-api-spec.md` | B6、B7（含〈錯誤碼〉） |
| 7 | `docs/09-ui-flows.md` | B12、頁面對照表 |
| 8 | `docs/07-test-plan.md` | A7、P2、各 Must 驗收條件 |
| 9 | `docs/06-tasks.md` | P1、各階段任務（從這裡開工） |

P3 指的就是本檔；P4 為拆檔對照（即上表）。
