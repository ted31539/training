# REVIEW.md

程式審查清單。完整規格見 `docs/07-test-plan.md`〈P2. 測試要求〉〈程式審查（全新 context）〉；畫面審查見同檔〈畫面審查（全新 context）〉。

## 原則
- 審查者沒有參與開發，不改任何檔案、不 commit；開始與結束各跑一次 `git status --porcelain`，兩次必須相同
- 不採信子 session 的摘要，指令自己重跑
- 發現分成「必修」與「建議」，只有必修擋進度；不審程式風格，不為了「可能更好」要求加抽象、檔案或彈性

## 輸入
- 起點 SHA（N 為本階段編號）、`git log --oneline <起點>..HEAD`、`git diff <起點>..HEAD`
- 子 session 回報（格式見 `docs/06-tasks.md`〈P1. 開發階段〉〈派工與回報規則〉）
- `docs/02-business-rules.md`、`docs/03-data-model.md`、`docs/04-api-spec.md`、`docs/07-test-plan.md` 的相關章節

## 清單
1. 重跑 `pnpm lint`、`pnpm typecheck`、`pnpm test`（有畫面時加 `pnpm e2e`），附輸出末段與 exit code；與回報不一致 → 必修
2. `pnpm check:acceptance <N>` 通過；逐條對照 `docs/07-test-plan.md`〈各 Must 驗收條件〉中階段 ≤ N 的列：測試標題以代號開頭、斷言真的驗證 Then 欄
3. `pnpm check:tests <起點>`：每一處被刪除的斷言或新增的 `.skip`／`.only`／`.todo`／`.fixme`，都要有經使用者確認的規格修改或回報中的說明，否則 → 必修
4. `git diff --stat <起點>..HEAD -- docs/` 與每個 commit 的檔案清單：實作 commit 沒有同時改 `docs/02`、`03`、`04`、`07`；規格修改有在回報列出（`CLAUDE.md`〈規範〉）
5. `CLAUDE.md`〈規範〉可從程式看出的項目：依路由前綴授權、`coachId` 只取自 `ctx.auth`、repository 第一個參數是 coachId、子表複合外鍵、業務規則在 `packages/shared/rules` 並附測試、時間存 UTC、錯誤碼只用 `docs/04-api-spec.md`〈錯誤碼〉
6. `CLAUDE.md`〈不做〉：沒有 v1 不做的功能、沒有 `dangerouslySetInnerHTML`／`innerHTML`／`eval`、沒有新增 `docs/05-architecture.md`〈B1. 技術選型〉未列且未經核准的套件、Worker 的 HTML 頁不反射 query 參數

## 必修
正確性錯誤、與 docs 不符、安全問題、測試被弱化或缺少、驗證結果與回報不符。

## 輸出
PASS／FAIL，接著「必修」與「建議」兩份清單，每條附檔案與行號、對應的 docs 章節或規範。
