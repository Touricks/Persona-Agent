# Profile Build Workspace 单飞行幂等 — 实施与验收报告

- Date: 2026-07-10
- Status: 实施 + 验收完成
- 前置诊断: 同目录 [analysis.md](analysis.md)
- 信息分级: 本报告区分 **已验证事实**（reviewer 独立复核或本报告作者亲自复核）、**executor 自报**（未独立复核）、**未验证/遗留**，逐处标注。

## TL;DR

针对诊断（analysis.md）确认的「POST /profile-builds 零幂等 + worker 离线时 run 吸收在 queued」问题，落地 workspace 单飞行方案：同一 workspace 同时只允许一个 queued/running run，重复触发返回 HTTP 409 并由前端自动接管既有 run。reviewer 独立复核 10 条验收标准全部 PASS（typecheck/lint/git diff --check exit 0、特性相关测试定向重跑全绿、浏览器脚本 reviewer 亲自重跑 verdict=true）。已知遗留两项：全仓 pnpm test 当前有 10 例 PersonaChatPage 失败（归属并行 chat 重构会话，非本特性）；AgentChatTranscriptImportRepository 新增的 23505 映射暂无独立单测。

---

## 1. 背景与裁决

诊断报告 analysis.md §3 用运行时实证确认：`POST /profile-builds` 对「重复触发构建」无任何幂等控制（三次点击→三个 run，POST 均 201），已有幂等只在「同一 run 内」生效（deterministic job_id 防重复投递）。§4 确认 worker 缺失时 `queued` 是无出口的吸收态。

用户裁决方案（对应 analysis.md §6「后端幂等 P0 建议」）：

- **workspace 单飞行**：同一 workspace 同时只允许一个 `queued`/`running` 的 profile build run；
- **重复触发返回 HTTP 409**：不采用「静默返回既有 run」的软幂等，而是显式 409 typed error，前端收到后自动接管既有 run。

## 2. 实施内容（按切片）

> 以下每个切片的「文件改动」为 executor 自报的落地清单；本报告作者已通过只读 `grep`/`sed` 核对关键文件、迁移正文与跨文件原语引用确实存在（见 §5）。测试通过与否的判定归入 §4 验收。

### 切片 A — DB + 契约（幂等核心）

- 新迁移 `packages/db/migrations/0013_profile_build_single_flight.sql`：
  - 前置 CTE 链清理残留 in-flight（一条 CTE 保证三表作用于同一批 run id）：`profile_build_runs` → `cancelled`（`result_summary` 追加 `cancelledReason:single_flight_migration`）、`profile_build_steps` → `skipped`、`queue_outbox` → `failed_final`（`last_error_redacted` 注明来源）；
  - 建部分唯一索引 `profile_build_runs_workspace_single_flight_idx ON profile_build_runs(workspace_id) WHERE status IN ('queued','running')`；先清理是因为若已有两条 in-flight 共享 workspace，`CREATE UNIQUE INDEX` 会失败。
- `packages/db/migrations/0000_persona_memory_v10.sql`（bootstrap，174 行处）：按 0006/0011 bootstrap-sync 约定同步同名部分唯一索引（bootstrap 无清理段，全新测试 schema 无残留 in-flight）。
- `packages/db/src/schema.ts`：`uniqueIndex` 声明该部分唯一索引。
- `packages/contracts/src/profile-build.ts`：导出 `profileBuildRunConflictErrorCode = "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT"`。
- `packages/db/src/profile-build-repository.ts`：事务内 `assertNoInFlightProfileBuildRun` 预检（命中给出带既有 runId 的友好 message）+ `mapSingleFlightUniqueViolation` 对 Postgres 23505 唯一冲突兜底（双保险，两条路径收敛到同一错误码）。
- 6 个新 repository 测试（`packages/db/src/profile-build-repository.test.ts`）。

### 切片 B — API（409 映射）

- `apps/api/src/profile-build-service.ts`：将 `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` 映射为 `ApiError(409)`。
- `apps/api/src/api.test.ts`：新增「二连 POST 201→409→终结后 201」用例（验证既有 run 终结后可重新触发）。
- Postman 版本化集合 `docs/core/testing/postman/version/202607092200-profile-build-single-flight.json`：增 conflict 409 用例（基于 `root.json` 复制，未直接改 root）。

### 切片 C — 前端(409 接管 + 入口守卫)

- `apps/web/src/profile/ProfileBuildPage.tsx`：
  - 新增纯函数 `hasInFlightProfileBuildRun`；
  - `startInFlightRef` 同帧连点闩（防同一渲染帧内双击各发一次 POST）；
  - 入口三重守卫（in-flight 状态 + ref 闩 + isStarting）；
  - 409 分支经 `resolveInFlightRunId` 自动接管既有 run（前端不解析 409 message，改走 trace overview 恢复既有 runId 并接续轮询）；
  - in-flight 时按钮禁用 + 文案 `t("build.run.inFlightBlocked")`；接管后渲染 `t("build.run.conflictResumed")`。
- `apps/web/src/i18n/locales/{en,zh}/profile.json`：两条新键（en/zh 同步补齐）。
- web 三个测试文件新增用例（`ProfileBuildPage.test.tsx`、`profile-build-client.test.ts` 等）。

### 修复切片 — 单飞行约束的连带影响

- `apps/worker/src/queue-runtime.test.ts`：新增 `terminateWorkspaceInFlightProfileBuildRuns` 前置终结（4 个 seed 辅助入口调用），修复单飞行约束暴露的 11 条 worker 集成测试失败（这些测试原先在同一 workspace 连续 seed 多个 in-flight run，现被新约束拒绝）。
- `packages/db/src/agent-chat-transcript-import-repository.ts`：`insertProfileBuildRun` 补同款 23505 → typed error 兜底（该路径同样会插入 profile_build_run，需收敛到同一错误码）。

### 切片 D — 端到端验证

- 新浏览器脚本 `apps/web/scripts/check-profile-build-single-flight.ts`，四步断言：
  1. 双并发 POST 恰一 201 一 409；
  2. reload 后按钮禁用 + in-flight 提示;
  3. UI 双击恰生成一个 run;
  4. （断言全过）。
- 证据落在 `apps/web/output/playwright/profile-build-single-flight/`（`01-ready-start-enabled.png`、`02-reload-start-disabled-inflight.png`、`03-double-click-single-run.png`、`evidence.json`）。
- curl 双并发独立复核 PASS；验证过程产生的残留 run 已清理。

## 3. 设计要点（供后人参考）

- **双保险幂等**：事务内预检（`assertNoInFlightProfileBuildRun`，命中给友好 409 message 带既有 runId）+ 部分唯一索引（`insert-insert` 竞态硬兜底，丢竞态的一方触发 23505，经 `mapSingleFlightUniqueViolation` 收敛到同一错误码）。两路径最终返回同一 `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT`。
- **不用 `FOR UPDATE`**：单飞行约束的语义是「不存在 in-flight 行」，没有既存行可加锁，行锁无法防两个事务同时插入；部分唯一索引才是正确的并发兜底。
- **前端不解析 message**：收到 409 后不依赖后端 message 文本提取 runId，改走 trace overview（`resolveInFlightRunId`）恢复既有 run 并接续轮询，避免前后端 message 契约耦合。
- **无需专门「防超卖」库**：Node/Fastify 生态此处等价于 Java 侧 DB 约束方案；仓库已有原语（pg 手写事务 + 23505 constraint 子串分派）已足够，本特性零新增依赖。

## 4. 验收结论（reviewer 独立复核，全部 PASS）

> 以下为 **已验证事实**：reviewer 独立复核（只读 + 亲自重跑测试与浏览器脚本），10 条验收标准全过。

- 10 条验收标准全部 PASS。
- `pnpm typecheck` / `pnpm lint` / `git diff --check` 三者 exit 0。
- 特性相关测试定向重跑全绿：db 5 个测试文件、web 99 例、api 409 用例。
- 浏览器脚本 `check-profile-build-single-flight.ts` reviewer 亲自重跑，`verdict = true`（双并发 POST 恰一 201 一 409、reload 后按钮禁用 + 提示、UI 双击恰一 run）。
- dev 库索引与 0013 journal 实证（索引确已建、迁移已入 journal）。
- Postman 版本化集合无密钥。
- 四个模块 README 已同步（`packages/db`、`packages/contracts`、`apps/api`、`apps/web`；本报告作者核对 git 工作树中这四个 README 均在改动列表内）。

**executor 自报（reviewer 已复核为通过，此处标注证据链）**：切片 D 的 curl 双并发独立复核 PASS、验证残留已清理 —— 该两项由 reviewer 重跑浏览器脚本 verdict=true 一并覆盖。

## 5. 本报告作者的只读复核

为使数字与文件路径经得起追问,本报告作者(reporter)执行了以下**只读**核对(未运行测试、未改任何代码):

- 迁移文件存在且正文与描述一致:`packages/db/migrations/0013_profile_build_single_flight.sql` 头注释明确「事务内 SELECT 预检给友好错误 + 部分唯一索引把丢竞态转成 23505 映射到同一 `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` 码」,CTE 清理段与部分唯一索引 DDL 均在;
- 跨文件原语引用实证:`PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` / `assertNoInFlightProfileBuildRun` / `mapSingleFlightUniqueViolation` / `terminateWorkspaceInFlightProfileBuildRuns` / `hasInFlightProfileBuildRun` / `resolveInFlightRunId` 分布于 contracts、db repository（含 test）、agent-chat-transcript-import-repository、api service（含 test）、worker queue-runtime.test、web ProfileBuildPage/profile-build-client 及验证脚本,与切片清单一致;
- 产物文件存在:Postman 版本化集合、浏览器脚本、`apps/web/output/playwright/profile-build-single-flight/` 四件证据。

## 6. 已知边界与遗留（未验证/待办）

- **全仓 pnpm test 现状**:当前有 10 例 `apps/web/src/chat/PersonaChatPage.test.tsx` 失败,**归属并行的 chat sender/channel 重构会话,非本特性引入**。executor 自报:本特性修复完成时全仓曾 657/657 绿(该时点未被 reviewer 独立复核,标注为 executor 自报)。git 工作树可见 `PersonaChatPage.tsx`、`chat.ts`、`persona-chat-*` 等大量 chat 相关改动,佐证并行会话正在同一工作树编辑。
- **AgentChatTranscriptImportRepository 的新 23505 映射暂无独立单测**:该 repository 的测试文件 `agent-chat-transcript-import-repository.test.ts` 处于并行会话编辑区,为避免文件域冲突未在本特性补测。建议其落地后补一条针对 `insertProfileBuildRun` 23505 → typed error 的独立用例。

## 7. 关键文件路径索引

- 迁移:`packages/db/migrations/0013_profile_build_single_flight.sql`、`packages/db/migrations/0000_persona_memory_v10.sql`(bootstrap 同步)
- Schema / 契约:`packages/db/src/schema.ts`、`packages/contracts/src/profile-build.ts`
- Repository:`packages/db/src/profile-build-repository.ts`(预检 + 23505 兜底)、`packages/db/src/agent-chat-transcript-import-repository.ts`(insertProfileBuildRun 兜底)
- API:`apps/api/src/profile-build-service.ts`(409 映射)、`apps/api/src/api.test.ts`
- 前端:`apps/web/src/profile/ProfileBuildPage.tsx`、`apps/web/src/i18n/locales/{en,zh}/profile.json`
- Worker 测试修复:`apps/worker/src/queue-runtime.test.ts`
- 验证:`apps/web/scripts/check-profile-build-single-flight.ts`、证据目录 `apps/web/output/playwright/profile-build-single-flight/`
- Postman:`docs/core/testing/postman/version/202607092200-profile-build-single-flight.json`

## 8. 建议后续动作

- 归类:本 draft 待用户裁决归类目录后经 `docs-finalize` 落到对应类型目录(本特性为「修正无幂等的错误行为」,倾向 `docs/fix/`;最终由用户决定)。
- 补测:并行 chat 会话落地后,补 `agent-chat-transcript-import-repository` 的 23505 映射独立单测。
- 真值文档:单飞行约束改变了「同 workspace 可并发多 run」的旧假设,建议主会话另行派单核对 `docs/core/architecture/modules/` 下 profile-build 相关模块真值与契约索引是否需要补记该约束(本报告不修改真值文档)。
- analysis.md §6 的 P1 建议(queued 超时监护、running lease、前端排队超时提示、POST 前 worker 健康检查)本次未实施,仍为开放项。
