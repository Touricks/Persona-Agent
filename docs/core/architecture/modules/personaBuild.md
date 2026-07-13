# personaBuild 模块（画像构建/合并，现状真值）

Status: current（audited 2026-07-06；2026-07-10 补记 workspace 单飞行触发约束与 run 生命周期监护；2026-07-11 补记 094 抽取全并发/参数 env 化/merge 截断止损/run 终态聚合）——「E1–E7 期间不建议编排图化」仍为现行有效指导（见框架评审 §3）
Scope: profileBuild 的运行触发约束（workspace 单飞行）、run 生命周期监护（queued 超时 / running lease / POST 健康门）、agentic 抽取、分域 merge 策略、版本/retention/restore、chat insufficient_profile 判定标准

> 本页为 personaBuild 模块的现状真值单页：构建工作流技术真值由 techstack + ADR 承载；框架评审（进展）外迁 `docs/feat/071-personaBuild-build-merge-framework-review.md`。

## 现行权威

- 技术真值：`docs/core/techstack/05-profile-build-workflow.md`（构建工作流）、`docs/core/techstack/06-versioning-retention-restore.md`（版本 / retention / restore）。
- 决策权威（读这里，不读底稿）：
  - `docs/core/decisions/ADR-012-profile-build-agentic-extraction-runtime.md` — agentic 抽取运行时。
  - `docs/core/decisions/ADR-013-dryrun-verify-tool-in-extraction-loop.md` — 抽取环内 dry-run/verify 工具。
  - `docs/core/decisions/ADR-014-merge-structured-with-memory-rhythm-tiers.md` — 结构化 merge 与记忆节律分层。
  - `docs/core/decisions/ADR-015-no-model-authored-numeric-persona-dimensions.md` — 禁模型自撰数值维度。
  - `docs/core/decisions/ADR-016-agentic-extraction-kill-criterion-verdict.md` — 抽取 kill 判据 verdict。

## 运行触发约束：workspace 单飞行（2026-07-10 起）

同一 workspace 同时只允许一个 `queued`/`running` 状态的 profile build run；**「同 workspace 可并发多 run」为已废弃的旧假设**。重复触发 `POST /api/workspaces/:workspaceId/profile-builds` 返回 HTTP 409 typed error，错误码为契约常量 `profileBuildRunConflictErrorCode = "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT"`（`packages/contracts/src/profile-build.ts`）。

实现为双保险：

- DB 部分唯一索引 `profile_build_runs_workspace_single_flight_idx ON profile_build_runs(workspace_id) WHERE status IN ('queued','running')`（迁移 `packages/db/migrations/0013_profile_build_single_flight.sql`，bootstrap 已同步）——insert-insert 竞态的硬兜底（23505 经 `mapSingleFlightUniqueViolation` 收敛到同一错误码）；
- 事务内预检 `assertNoInFlightProfileBuildRun`（`packages/db/src/profile-build-repository.ts`）——命中时给出带既有 runId 的友好 message。`agent-chat-transcript-import-repository` 的 `insertProfileBuildRun` 路径同样收敛到该错误码。

前端收到 409 后不解析 message，而是重新读取专用 Profile Build run list，选择 `queued`/`running` run，并通过 `/profile-builds/:profileBuildRunId/status` 接续轮询；in-flight 时构建入口禁用。实施与验收记录：`docs/fix/085-profile-build-run-idle-diagnosis/implementation.md`。

## run 生命周期监护（2026-07-10 起）

单飞行索引让 worker 缺失时的僵尸 `queued`/`running` run **永久占住** workspace 锁，堵死后续所有 POST。生命周期监护把僵尸 run 收敛为 `failed` 从而解锁——因此它不只是可观测性，而是单飞行的正确性配套。设计真值：`docs/feat/086-profile-build-run-lifecycle-guard/design.md`（裁决 D1–D9）。

四个组成部分：

1. **queued 超时监护（API 进程 sweeper + POST 内联 reconcile）**。判定/回收纯 SQL 原子谓词 UPDATE 归 repository（`packages/db/src/profile-build-repository.ts` 的 `expireStalledProfileBuildRuns`，收阈值参数，db 包不读 env），调度归 API runtime（`apps/api/src/profile-build-run-sweeper.ts`，启动即跑首轮后按 `PROFILE_BUILD_SWEEP_INTERVAL_MS` 定时，单飞行防重入）。`POST /profile-builds` 开头先内联 reconcile 再做单飞行预检，避免死 run 永久 409。两条规则（同一事务，防跨-workspace backlog 误杀）：
   - **Q1（未投递超时）**：`status='queued' AND created_at < now()-Tq` 且对应 outbox 行仍 `('pending','failed_retryable')` → 原子抢占该 outbox 置 `failed_final`（`last_error_redacted='terminated by profile build queued watchdog'`），抢到才把 run 置 `failed`（`resultSummary.failureCode='WORKER_UNAVAILABLE'`）。同事务终结 outbox 杜绝 worker 重启补跑；publisher 已把 outbox 推进到 `publishing/sent` 则不命中（worker 进程在场，交还正常链路）。
   - **Q2（已投递但 worker 消失）**：`status='queued' AND created_at < now()-Tq` 且 `worker_heartbeats` 无 `last_seen_at >= now()-F` 且 `queues ? 'profile-build'` 的新鲜行 → run 置 `failed`（`WORKER_UNAVAILABLE`）；仍 pending 的 outbox 一并终结，已 sent 的保留。
2. **running lease（行内列 + worker 定时续租 + sweeper 回收）**。`profile_build_runs` 增列 `lease_expires_at`/`lease_owner`（不进 DTO，运营内态）。初始 lease 随 `markProfileBuildStarted` 写入；worker 按 `WORKER_RUN_LEASE_RENEW_MS` 定时器续租（`renewProfileBuildRunLease`，返回 `lost` 即停止续租并日志，不中断进行中的 LLM 调用）——定时器续租使 TTL 与步长解耦，长构建步骤不被误回收。sweeper 与 Q1/Q2 同机制回收：`status='running' AND (lease_expires_at < now() OR (lease_expires_at IS NULL AND updated_at < now()-30min))` → `failed`（`resultSummary.failureCode='RUN_LEASE_EXPIRED'`）。
3. **补跑防御（终态守卫 + terminal-skip）**。`markProfileBuildStarted` 的 `markRunRunning` 加 `AND status IN ('queued','running')` 守卫；对 terminal run 返回 `alreadyTerminal:true`（不写 started step/skeleton toolcall），handler 收到即 `skippedReason:"run_already_terminal"`——消化「已 sent job 滞留 Redis 被 worker 重启后消费」与「BullMQ stalled-job 重投」。`updateProfileBuildRunFinalStatus` 加 `AND status IN ('queued','running','completed','completed_no_delta','completed_partial')`（显式排除 failed/cancelled，保留 completed→completed_partial 升级），0 行抛 `PROFILE_BUILD_RUN_ALREADY_TERMINAL` → 事务回滚，避免「版本已存但 run failed」脏态；`finalizeProfileBuildTrace`/`savePersonaVersion`/`markProfileBuildRunCompletedNoDelta` 另有 `assertRunNotTerminal` 读检查兜底。
4. **POST 前置健康门（心跳新鲜度，DB-only 信号）**。worker 每 `WORKER_HEARTBEAT_INTERVAL_MS` 先 `pingRedis()` 成功才 upsert `worker_heartbeats(id={hostname}:{pid}, queues, last_seen_at)`（心跳=进程+Redis 双健康；ping 失败跳过本轮，心跳自然陈旧翻转健康信号）；启动先写一轮，graceful shutdown 删自身行。`ProfileBuildService.startProfileBuild` 在 inline reconcile 之后、原有流程之前调 `isWorkerQueueHealthy({queueName:'profile-build', freshnessMs:F})`，不健康即 `ApiError(503, "WORKER_UNAVAILABLE", ...)`。不给 API 加 Redis 依赖（Redis ping 测的是 Redis 不是 worker，085 恰是 Redis 绿、worker 缺失的假阳性）。

错误码（契约常量，`packages/contracts/src/profile-build.ts`）：`profileBuildWorkerUnavailableErrorCode = "WORKER_UNAVAILABLE"`（POST 503 envelope `error.code` 与 queued 超时的 `resultSummary.failureCode` 共码）、`profileBuildRunLeaseExpiredErrorCode = "RUN_LEASE_EXPIRED"`（lease 回收的 `resultSummary.failureCode`）。前端（`apps/web/src/profile/`）：queued 且 `age(createdAt) > 60s`（`isProfileBuildRunQueuedOverdue`，基准 server `createdAt`）渲染 amber 停留告警；failed 按 `selectRunFailureCode` 切专属文案；503 action error 走 `t("build.errors.workerUnavailable")`——文案 en/zh 同步（`build.outcome.queuedOverdue*` / `failedWorkerUnavailableBody` / `failedLeaseExpiredBody` / `build.errors.workerUnavailable`）。

时序参数（env + 代码默认；repository 收参数保持 env-free）：

| 变量 | 进程 | 默认 | 语义 |
|---|---|---|---|
| `PROFILE_BUILD_QUEUED_TIMEOUT_MS` | api | 120000 | Q1/Q2 的 Tq |
| `PROFILE_BUILD_SWEEP_INTERVAL_MS` | api | 30000 | sweeper 周期（启动即跑首轮） |
| `WORKER_HEALTH_FRESHNESS_MS` | api | 45000 | 心跳新鲜窗 F（=3×心跳周期） |
| `WORKER_HEARTBEAT_INTERVAL_MS` | worker | 15000 | 心跳周期 |
| `WORKER_RUN_LEASE_RENEW_MS` | worker | 30000 | 续租周期 |
| `WORKER_RUN_LEASE_TTL_MS` | worker | 180000 | lease TTL（=6×续租周期） |

三级信号单调递进：worker 死后 ~45s POST 开始 503；已接受的 queued run 在 120s+≤30s 内被 sweep 为 `failed`；前端 60s 先亮黄色提示、~2.5min 内转红色失败。与单飞行的关系：run 被监护置 `failed` 即从部分唯一索引谓词（`status IN ('queued','running')`）中退出，workspace 锁释放，后续 POST 恢复可用。迁移 `packages/db/migrations/0014_profile_build_lifecycle_guard.sql`（lease 两列 + `worker_heartbeats` 表，bootstrap 已镜像）。E2E 三段式验收证据：`docs/feat/086-profile-build-run-lifecycle-guard/e2e-evidence/`（503 健康门 en/zh、queued-overdue→WORKER_UNAVAILABLE 补跑防御、RUN_LEASE_EXPIRED 回收）。

## fix/094 现状事实（2026-07-11 落地）

094（原 092，恢复点与完整记录见 `docs/fix/094-profile-build-cost-trace/`）改变了抽取并发、推理参数注入、merge 截断处置与 run 终态翻转四处现状事实：

- **五域抽取全并发**：抽取不再有「role_profile 域先行、其余四域并发上限 2」的串行门——五域进同一并发池全并发跑（`apps/worker/src/profile-section-extraction-service.ts`，牺牲串行墙钟换总时长）。section 并发默认 5，env `PROFILE_BUILD_SECTION_CONCURRENCY`（非正整数即启动抛错）。**失败聚合语义不变**：核心域 `role_profile` 失败仍失败全 run，non-core 域失败仍 `completed_partial`；差异只在时机——所有 section 跑完后按结果统一抛出（`throwForSectionFailures`），不再在核心域失败时提前 fail-fast。共享 token 前缀（ADR-012 缓存经济，仅每域附加指导段不同）在并发下仍保持。
- **抽取/merge 推理参数 env 化**：`PROFILE_EXTRACTION_REASONING_EFFORT`（默认 medium）、`PROFILE_EXTRACTION_THINKING`（默认 enabled）、`PROFILE_MERGE_REASONING_EFFORT`（默认 medium）集中于 loader `apps/worker/src/model-reasoning-config.ts`；每个默认值即 091/D4 的既有行为，未设 env 字节复现原行为，非白名单值（如 `ultra`/`-3`）在 worker 启动即抛错。dev-worker 一次读取后注入 provider/model 构造，下游不再直读 `process.env`。
- **merge 截断止损**：`defaultMergeMaxOutputTokens` 提到 16384（`apps/worker/src/profile-merge-provider.ts`）；当 provider 返回截断（`ProfileMergeProviderError.truncated`，providerStatus=incomplete）时第二次尝试预算翻倍（`truncationRetryMaxOutputTokens = defaultMergeMaxOutputTokens × 2`），非截断类 provider 错误重试沿用同参数；两次尝试都失败落 deterministic fallback（`buildFallbackComputation`，`mergeStrategy` 非 `"llm"`）。「每 run target 最多真调一次」的 replay 幂等不变。
- **run 终态聚合翻转**：`savePersonaVersion` 不再按 target 写 run 终态（新增内部开关 `finalizeRunStatus`，orchestrator 传 `false`，版本/head/blocks/trace 仍逐 target 持久化）；改为全部 target 合并/保存后由 `finalizeAggregateRunStatus` 聚合翻转一次——任一 target 产出真实 commit → `completed`，全部 target no-delta → `completed_no_delta`。双 target 场景下首个 target save 后 run 保持 `running`，直到循环结束。终态→retention→write_trace 顺序与 `updateProfileBuildRunFinalStatus` 幂等（崩溃重投递重达时空转 re-finalize）均保持。

## 框架评审（进展，§3 现行有效）

- `docs/feat/071-personaBuild-build-merge-framework-review.md`：merge 策略现状、chat insufficient_profile 判定标准、外层编排迁移 LangGraph/deepagent 的复杂度评估、版本回滚与 checkpointer 关系。**§3「E1–E7 期间不建议编排图化」为现行有效指导**（其余节为讨论稿，落地需另立 ADR）。
