---
type: fix
scope: web
layers: [web]
status: completed
date: 2026-07-10
---

# 089 — Profile Build 409 同 runId 接管后轮询永久卡 loading

- 创建: 2026-07-10
- 来源: docs/fix/088-web-profile-build-progress-ux/verification.md「被驳回的 3 条」第三条——机制属实，判定为 086 时代既有缺陷，另开本 fix。
- 分支: 0710_dev

## 缺陷机制

`apps/web/src/profile/ProfileBuildPage.tsx`：

1. 轮询 effect（deps `[activeRunId, workspaceId]`）内的 `pollRunDetail` 在首次 fetch 返回 error 态时 `setRunDetailState(error)` 后直接 return——不设定时器、无重试，轮询链就此断裂。
2. 此时 error 态使 `hasInFlightProfileBuildRun` 返回 false，"开始构建"按钮未被阻塞；用户再点触发 `startProfileBuild` → 后端 409（该 run 实际仍 queued/running）→ 接管路径 `resolveInFlightRunId` 解析回**同一个 runId**。
3. `setActiveRunId(runId)` 同值更新不触发 effect 重跑（deps 未变），而 `setRunDetailState({status:"loading"})` 已执行——页面永远停在 loading 横幅，零后续请求，直到手动刷新。

触发链：挂载恢复在途 run + 首次 detail fetch 瞬时失败 + 用户再点开始 + 409 接管同 run。

## 修法裁决

采用 **pollGeneration 计数器**：新增单调递增 state 计入轮询 effect deps，409 接管路径在 `setActiveRunId` 同时 bump，强制 effect 重建并重启轮询。

否决的候选：

- `setActiveRunId(undefined)` 再置回——React 18 自动批处理下同一异步任务内两次更新合并，最终值与旧值相等，deps 仍不变，effect 不重跑，修法本身不成立。
- `pollRunDetail` error 态加自动有限重试——改变错误呈现语义（error 横幅会被静默刷新竞争），持久 5xx 下引入重试风暴面，超出最小修复面。

## 约束（不得破坏）

- 086 单飞语义：409 只接管 queued/running（`selectResumableProfileBuildRunId`），run 已终态则回落 actionError。
- 088 挂载恢复语义：`selectLatestProfileBuildRunId` 不限状态、非侵占（`current ?? latest`）、终态 run 取一次不轮询。

## 测试口径

仓库纪律禁 mock 内部模块；先例为 `vi.stubGlobal("fetch", ...)`（trace-console-proxy.test.ts 等）。单测锁：error→start→409→同 runId 接管后 detail 请求再次发出、状态脱离 loading；终态 run 接管后不再排定时器。

## 实现结果（executor 交付）

- 修法：轮询 + 挂载恢复逻辑抽取为导出 hook `useProfileBuildRunPolling(workspaceId)`，内置 `pollGeneration` 单调计数器入轮询 effect deps；统一 `reconnectRun(runId)` 入口（setActiveRunId + loading + bump），409 接管与成功路径共用。086 选择器/actionError 回落留在页面未动；088 非侵占合并与终态一次即停逐字迁入 hook。
- 新测试 `apps/web/src/profile/useProfileBuildRunPolling.test.ts`：happy-dom renderHook + `vi.stubGlobal("fetch")` + fake timers，3 用例（同 runId 接管重启轮询/终态接管不再排请求/queued 接管持续 2s 轮询）。
- 红→绿证据：临时移除 `pollGeneration` dep 后核心用例失败（detail fetch 冻结在 1 次，卡 loading），恢复后全绿——精确复现死锁。
- 新增 test-only devDeps：`happy-dom`、`@testing-library/react`（仓库此前无 DOM 测试基建；per-file `@vitest-environment happy-dom` pragma，不动全局配置）。

## Gates

- typecheck ✅；`vitest run apps/web/src`（排除 stale worktree 拷贝）✅ 263/263；`git diff --check` ✅。
- 字面 `pnpm lint` / `pnpm test apps/web/src` 被 `.claude/worktrees/` 两个残留 worktree（confident-tesla-0d394a、exciting-hamilton-91a582）污染：eslint 报 multiple TSConfigRootDirs、vitest 扫进无 node_modules 的拷贝。`eslint . --ignore-pattern '.claude/**'` EXIT=0 证明真实代码零 lint 错误。环境遗留项，非本改动引入。

## 并行会话备注

同一工作树同时有 090（copy placement）未提交改动：locales、ProfileBuildPage.test.tsx、ProfileBuildPage.tsx 后半 hunks 属 090。本任务提交按 hunk 精确暂存切分，README 页面条目行内混改亦手工拆分。

## 状态

- [x] 机制亲核（主会话读码确认）
- [x] executor 实现
- [x] 验收：主会话亲核全量 diff（hook 语义迁移逐字比对、086/088 约束逐条核）+ executor 红→绿证据 + 263/263 测试；独立 reviewer 复核未另行执行（用户裁决直接收尾归档）
- [x] gates（见上，lint/test 以排除 stale worktree 的等价命令为证据）
- [x] commit: 79483836 `fix(web): 画像构建 409 同 runId 接管后轮询永久卡 loading——pollGeneration 计数器强制重启轮询 effect (089)`（按 hunk 精确切分，未混入并行 090 改动）
