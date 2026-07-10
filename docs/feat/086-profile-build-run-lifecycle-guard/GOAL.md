# GOAL: Profile Build run 生命周期监护（queued 超时 / running lease / 前端告警 / POST 健康门）

- Status: ready-for-execution（2026-07-10）
- 设计真值: 同目录 `design.md`（裁决 D1–D9；执行中与本文件冲突时以 design.md 为准并回报）
- 分支: 在当前工作树分支（0707_v12_s1）上继续；**工作树已有未提交改动（P0 单飞行 + chat 相关），不得回滚或覆盖**
- 编排纪律: 每个切片派给独立 executor（无会话历史，切片 prompt 自包含）；S1→S2 串行；S3 与 S1 并行；S6 依赖 S3；S4、S5 互相并行（依赖 S1+S2+S3）；S7 收尾
- 全局验收门（每切片必跑）: `pnpm typecheck && pnpm lint && git diff --check`，外加切片各自的测试命令
- 全局纪律: 最终链路禁 mock（测试只可 mock 真外部边界：provider、时间/随机）；不得 mock 内部 repository/route/worker job；UI 文案走 `t()` 且 en/zh 同步；改代码的模块同步更新其 `README.md`

## 背景速写（每个切片 prompt 需附带）

Profile Build 走事务性 outbox：API 在一个事务里写 `profile_build_runs(status='queued')` + 7 条 skeleton steps + `queue_outbox(status='pending')` 后返回 201；投递 BullMQ 与 queued→running 推进全部发生在 worker 进程内。worker 缺失时 queued 是无出口吸收态；worker 被杀会留下僵尸 running。P0（同 workspace 单飞行，409 + 部分唯一索引 `profile_build_runs_workspace_single_flight_idx`）已落地——因此僵尸 run 还会永久堵死后续 POST。本任务落地四件事：
1. **queued 超时监护**（API 进程 sweeper + POST 内联 reconcile；Q1 未投递超时 / Q2 心跳陈旧超时；fail 码 `WORKER_UNAVAILABLE`，同事务终结 pending outbox 防补跑）；
2. **running lease**（run 行内 `lease_expires_at/lease_owner` 列，worker 定时器续租，sweeper 回收，fail 码 `RUN_LEASE_EXPIRED`；终态写加 status 守卫防 failed→completed 复活）；
3. **前端 queued 停留告警**（createdAt 基准 60s 阈值警示态）+ `WORKER_UNAVAILABLE`/`RUN_LEASE_EXPIRED` 失败态专属文案；
4. **POST 前置健康门**（新表 `worker_heartbeats`，worker 每 15s ping Redis 成功后 upsert；API 判 45s 新鲜度，不健康 503 `WORKER_UNAVAILABLE`）。

时序参数（env + 默认值）：`PROFILE_BUILD_QUEUED_TIMEOUT_MS=120000`、`PROFILE_BUILD_SWEEP_INTERVAL_MS=30000`、`WORKER_HEALTH_FRESHNESS_MS=45000`（以上 api）；`WORKER_HEARTBEAT_INTERVAL_MS=15000`、`WORKER_RUN_LEASE_RENEW_MS=30000`、`WORKER_RUN_LEASE_TTL_MS=180000`（以上 worker）。repository 方法一律收阈值参数，packages/db 不读 env。

---

## S1 — packages/db：schema/迁移 + worker 心跳 repository

**依赖**: 无。**可并行**: 与 S3 并行（文件域不相交）。

**涉及文件**: `packages/db/migrations/0014_profile_build_lifecycle_guard.sql`（新建）、`packages/db/migrations/0000_persona_memory_v10.sql`、`packages/db/src/schema.ts`、`packages/db/src/schema.test.ts`、`packages/db/src/worker-heartbeat-repository.ts`（新建）、`packages/db/src/worker-heartbeat-repository.test.ts`（新建）、`packages/db/src/index.ts`、`packages/db/package.json`、`packages/db/README.md`。

**实现要点**:
1. 新迁移 `0014_profile_build_lifecycle_guard.sql`：
   - `ALTER TABLE profile_build_runs ADD COLUMN lease_expires_at timestamptz, ADD COLUMN lease_owner text;`
   - `CREATE TABLE worker_heartbeats (id text PRIMARY KEY, worker_name text NOT NULL, queues jsonb NOT NULL DEFAULT '[]'::jsonb, last_seen_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now());`
   - 文件头注释说明用途与镜像惯例（参照 `0013_profile_build_single_flight.sql` 的注释风格）。
2. 按 0006/0011/0013 惯例把同样的列与表**镜像进 0000 bootstrap**（`0000_persona_memory_v10.sql`——测试隔离 schema 只跑 0000）。
3. `schema.ts`：profileBuildRuns 增两列；新增 `workerHeartbeats` pgTable；`schemaTableNames` 增 `"worker_heartbeats"`；`schema.test.ts` 相应断言（跟随该文件既有模式）。
4. 新 `worker-heartbeat-repository.ts`（类 `WorkerHeartbeatRepository`，构造收 `Pool`，风格对照 `apps/worker/src/outbox-repository.ts` 与 `packages/db/src/workspace-repository.ts`）：
   - `upsertWorkerHeartbeat({ id, workerName, queues }: { id: string; workerName: string; queues: readonly string[] }): Promise<void>` — `INSERT ... ON CONFLICT (id) DO UPDATE SET last_seen_at=now(), queues=..., worker_name=...`；
   - `deleteWorkerHeartbeat(id: string): Promise<void>`；
   - `isWorkerQueueHealthy({ queueName, freshnessMs }: { queueName: string; freshnessMs: number }): Promise<boolean>` — `SELECT EXISTS (... WHERE last_seen_at >= now() - ($2::bigint || ' milliseconds')::interval AND queues ? $1)`（毫秒转 interval 的写法自行确保参数化正确）。
5. `index.ts` 增 `export * from "./worker-heartbeat-repository";`；`package.json` exports map 增 `"./worker-heartbeat-repository"` 条目（对照既有条目格式）。
6. `worker-heartbeat-repository.test.ts`：真实 Postgres 隔离 schema（照抄 `profile-build-repository.test.ts:34-58` 的 bootstrap 模式，跑 0000 迁移）。用例：upsert 后 healthy=true；`UPDATE worker_heartbeats SET last_seen_at = now() - interval '2 minutes'` 后 healthy=false（**操纵存量时间戳，不 mock 时钟**）；queues 不含目标队列时 false；delete 后 false；无任何行时 false。
7. `packages/db/README.md`：文件清单/行为/消费者补记两处新增。

**验收**: `pnpm --filter @persona-memory/db db:check`（把新测试文件加进 db:check 的 vitest 列表）通过；`pnpm typecheck && pnpm lint && git diff --check` 通过。psql 或测试证明 0000 与 0014 两条路径 schema 一致（至少：测试 schema 由 0000 建出含新列/新表）。

---

## S2 — packages/db：profile-build-repository 生命周期方法

**依赖**: S1（需要新列/新表已在 schema 与 0000 中）。**可并行**: 与 S6 并行。

**涉及文件**: `packages/db/src/profile-build-repository.ts`、`packages/db/src/profile-build-repository.test.ts`、`packages/db/README.md`。

**实现要点**（全部遵循该文件既有的「显式列 RETURNING + mapProfileBuildRunRow」模式；新方法均不改既有 DTO——lease 列不进返回 mapper）:
1. **`expireStalledProfileBuildRuns(input: { queuedTimeoutMs: number; heartbeatFreshnessMs: number; legacyRunningTimeoutMs?: number }): Promise<Array<{ id: string; workspaceId: string; previousStatus: "queued" | "running"; failureCode: string }>>`** — 单事务，依序执行（错误码常量从 `@persona-memory/contracts` 导入，见 S3）：
   - **Q1**：先原子抢占超时未投递的 outbox 行：`UPDATE queue_outbox SET status='failed_final', last_error_redacted='terminated by profile build queued watchdog', next_attempt_at=NULL, updated_at=now() WHERE queue_name='profile-build' AND status IN ('pending','failed_retryable') AND payload->>'profileBuildRunId' IN (SELECT id FROM profile_build_runs WHERE status='queued' AND created_at < now() - Tq) RETURNING payload->>'profileBuildRunId' AS run_id`；随后仅对**抢占到的 runId 集合**执行 `UPDATE profile_build_runs SET status='failed', result_summary = coalesce(result_summary,'{}'::jsonb) || '{"failureCode":"WORKER_UNAVAILABLE"}'::jsonb, updated_at=now() WHERE id = ANY(...) AND status='queued' RETURNING ...`。
   - **Q2**：`UPDATE profile_build_runs SET status='failed', result_summary=...WORKER_UNAVAILABLE..., updated_at=now() WHERE status='queued' AND created_at < now() - Tq AND NOT EXISTS (SELECT 1 FROM worker_heartbeats WHERE last_seen_at >= now() - F AND queues ? 'profile-build') RETURNING ...`；对 Q2 命中的 run 顺带终结其仍处 `('pending','failed_retryable')` 的 outbox 行（已 sent 的不动）。
   - **lease 回收**：`UPDATE profile_build_runs SET status='failed', result_summary=...RUN_LEASE_EXPIRED..., updated_at=now() WHERE status='running' AND ((lease_expires_at IS NOT NULL AND lease_expires_at < now()) OR (lease_expires_at IS NULL AND updated_at < now() - legacyTimeout)) RETURNING ...`（legacyTimeout 默认 30min）。
   - 对所有被 fail 的 run，复用 `markProfileBuildRunFailed` 的步骤置败形状（`profile-build-repository.ts:1420-1427`：steps 中 queued/running → failed + errorSummary.failureCode + finished_at）。
   - Tq/F/legacy 一律以毫秒参数注入 SQL（参数化 interval），**不在 db 包读 env**。
2. **`renewProfileBuildRunLease(input: { workspaceId: string; profileBuildRunId: string; leaseTtlMs: number; leaseOwner: string }): Promise<"renewed" | "lost">`** — `UPDATE profile_build_runs SET lease_expires_at = now() + ttl, lease_owner=$owner, updated_at=now() WHERE workspace_id=$1 AND id=$2 AND status='running'`；rowCount 0 → `"lost"`。
3. **`markProfileBuildStarted` 扩展**（`profile-build-repository.ts:555`）：
   - 输入类型 `MarkProfileBuildStartedInput` 增可选 `leaseTtlMs?: number; leaseOwner?: string`；
   - `markRunRunning`（`:1545`）UPDATE 增 `AND status IN ('queued','running')` 守卫，并在 SET 中写入 `lease_expires_at = now() + ttl`（ttl 缺省用 180000）与 `lease_owner`；
   - 0 行时回读该 run：不存在 → 维持 `PROFILE_BUILD_RUN_NOT_FOUND`；terminal（failed/cancelled/completed/completed_no_delta/completed_partial）→ `markProfileBuildStarted` **不写 started step、不写 skeleton toolcall**，返回 `{ run, steps: [], workflowToolCalls: [], alreadyTerminal: true }`；
   - `MarkProfileBuildStartedResult` 增可选 `alreadyTerminal?: true`。
4. **终态写守卫**：
   - `updateProfileBuildRunFinalStatus`（`:2587`）WHERE 增 `AND status IN ('queued','running','completed','completed_no_delta','completed_partial')`（显式排除 failed/cancelled——必须保留 completed→completed_partial 升级路径）；0 行 → 抛新 error code `PROFILE_BUILD_RUN_ALREADY_TERMINAL`（加入 `ProfileBuildRepositoryErrorCode` union）；
   - `finalizeProfileBuildTrace`、`savePersonaVersion`、`markProfileBuildRunCompletedNoDelta`（1190 附近的 no-delta 路径）在 `getProfileBuildRun` 后加 `assertRunNotTerminal(run)`（failed/cancelled 时抛同码）。
5. 测试（沿用文件既有 helper 与隔离 schema；**时间谓词一律通过 SQL 改写存量 created_at / lease_expires_at / last_seen_at 实现，不 mock 时钟**）：
   - Q1：老 queued run + pending outbox → expire 后 run failed（failureCode=WORKER_UNAVAILABLE）+ outbox failed_final + steps failed；
   - Q1 反例：老 queued run + outbox 已 sent + 新鲜心跳 → 不动（防 backlog 误报）；
   - Q2：老 queued run + outbox sent + 无新鲜心跳 → failed；
   - lease：running run 的 lease_expires_at 拨到过去 → failed（RUN_LEASE_EXPIRED）；NULL lease + updated_at 拨过 30min → failed；新鲜 lease → 不动；
   - `renewProfileBuildRunLease`：running → renewed 且 lease_expires_at 前移；run 被 fail 后 → lost；
   - terminal-skip：对 failed run 调 `markProfileBuildStarted` → `alreadyTerminal: true` 且无新 step/toolcall 行；对 running run 重复调 → 幂等如旧；
   - 终态守卫：手工把 run 置 failed 后调 `savePersonaVersion` / `finalizeProfileBuildTrace` → 抛 `PROFILE_BUILD_RUN_ALREADY_TERMINAL` 且（对 savePersonaVersion）persona_version_commits 无新行（事务回滚验证）；completed→completed_partial 升级路径回归不破。
6. `README.md` 同步。

**验收**: `pnpm --filter @persona-memory/db db:check` 全绿；`pnpm typecheck && pnpm lint && git diff --check`。

---

## S3 — packages/contracts：错误码常量

**依赖**: 无。**可并行**: 与 S1 并行。

**涉及文件**: `packages/contracts/src/profile-build.ts`、`packages/contracts/src/contracts.test.ts`、`packages/contracts/README.md`。

**实现要点**: 在 `profileBuildRunConflictErrorCode`（`profile-build.ts:16`）旁新增并注释语义：
```ts
// Emitted with HTTP 503 when no fresh worker heartbeat covers the profile-build queue, and written
// into run.resultSummary.failureCode when the queued watchdog expires an undelivered run.
export const profileBuildWorkerUnavailableErrorCode = "WORKER_UNAVAILABLE";
// Written into run.resultSummary.failureCode when a running run's worker lease expires and the
// sweeper reclaims it (zombie running run).
export const profileBuildRunLeaseExpiredErrorCode = "RUN_LEASE_EXPIRED";
```
`contracts.test.ts` 增字面量断言（跟随 conflict code 的既有测法）。README 同步。

**验收**: `pnpm --filter @persona-memory/contracts test`（或仓库既定的 contracts 测试命令）通过；`pnpm typecheck && pnpm lint && git diff --check`。

---

## S4 — apps/api：健康门 + 内联 reconcile + sweeper

**依赖**: S1、S2、S3。**可并行**: 与 S5、S6 并行（文件域不相交）。

**涉及文件**: `apps/api/src/profile-build-service.ts`、`apps/api/src/profile-build-run-sweeper.ts`（新建）、`apps/api/src/runtime-services.ts`、`apps/api/src/api.test.ts`、`apps/api/README.md`。

**实现要点**:
1. `ProfileBuildService` 依赖扩展：`{ profileBuildRepository, workerHeartbeatRepository, queuedTimeoutMs, heartbeatFreshnessMs }`（阈值由调用方传入）。`startProfileBuild` 开头依序：
   - `await this.profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs, heartbeatFreshnessMs })`（内联 reconcile：先清 stale run 再做单飞行预检，避免死 run 永久 409）；
   - `await this.workerHeartbeatRepository.isWorkerQueueHealthy({ queueName: "profile-build", freshnessMs: heartbeatFreshnessMs })` 为 false → `throw new ApiError(503, profileBuildWorkerUnavailableErrorCode, "Profile build worker is not running or unreachable. Start the worker and retry.")`；
   - 之后走原有 `startProfileBuild` 流程。
2. 新 `profile-build-run-sweeper.ts`：`startProfileBuildRunSweeper({ profileBuildRepository, intervalMs, queuedTimeoutMs, heartbeatFreshnessMs, log }): { stop(): void }`——启动立即跑首轮，之后 setInterval；单飞行防重入 flag（模式对照 `apps/worker/src/dev-worker.ts:227-241` 的 outbox publisher）；每轮命中的 run 以 JSON 行日志输出（event: `profile_build_run_expired`，含 runId/previousStatus/failureCode）；异常捕获后日志，不得让 interval 挂掉。
3. `runtime-services.ts`：构建 `WorkerHeartbeatRepository(pool)`；env 解析小函数（`PROFILE_BUILD_QUEUED_TIMEOUT_MS` 默认 120000、`PROFILE_BUILD_SWEEP_INTERVAL_MS` 默认 30000、`WORKER_HEALTH_FRESHNESS_MS` 默认 45000；非法值抛错，模式对照 `apps/worker/src/dev-worker.ts:189-207`）；注入 service；启动 sweeper 并在 `close()` 中 `stop()`；`readinessChecks` 增 `postgres-worker-heartbeat-repository`、`profile-build-run-sweeper` 两项。
4. `api.test.ts`：
   - **先 `rg -n "profile-builds" apps/api/src/api.test.ts` 清点所有 POST 用例**，为每个走到 201/409 的既有用例在夹具里种一行新鲜心跳（`INSERT INTO worker_heartbeats (id, worker_name, queues) VALUES ('test:1','profile-build-worker','["profile-build"]'::jsonb)`——这是数据准备，worker 进程本就不在 API 测试边界内，不算 mock）；
   - 新用例：无心跳（或心跳 last_seen_at 拨旧）→ POST 503 envelope `error.code === "WORKER_UNAVAILABLE"`；
   - 新用例：种新鲜心跳 + 手工插入一个 created_at 拨老 2min 的 queued run 与 pending outbox → POST → 老 run 被 reconcile 置 failed、outbox failed_final、新 run 201（单飞行解锁验证）。
5. `README.md` 同步（新文件、健康门行为、sweeper、env 表）。

**验收**: `pnpm --filter @persona-memory/api api:check` 全绿；`pnpm typecheck && pnpm lint && git diff --check`。

---

## S5 — apps/worker：心跳循环 + lease 续租 + terminal-skip

**依赖**: S1、S2、S3。**可并行**: 与 S4、S6 并行。

**涉及文件**: `apps/worker/src/worker-heartbeat.ts`（新建）、`apps/worker/src/dev-worker.ts`、`apps/worker/src/profile-build-handler.ts`、`apps/worker/src/queue-runtime.test.ts`、`apps/worker/README.md`。

**实现要点**:
1. 新 `worker-heartbeat.ts`：`startWorkerHeartbeat({ repository, taskClient, workerId, workerName, queues, intervalMs }): { stop(): Promise<void> }`：
   - 每轮先 `await taskClient.pingRedis()`（`bullmq-task-client.ts:87`），成功才 `upsertWorkerHeartbeat`；失败仅日志、跳过本轮（心跳变陈旧即健康信号翻转，不抛出）；
   - 启动时同步先写一轮（在 dev-worker ready 日志之前完成）；
   - `stop()`：clearInterval + `deleteWorkerHeartbeat(workerId)`（best-effort，出错吞掉并日志）。
   - `workerId = \`${hostname()}:${process.pid}\``；`queues` 用 dev-worker 实际注册的四队列。
2. `dev-worker.ts`：构建 `WorkerHeartbeatRepository(pool)`；`WORKER_HEARTBEAT_INTERVAL_MS`（默认 15000）、`WORKER_RUN_LEASE_RENEW_MS`（默认 30000）、`WORKER_RUN_LEASE_TTL_MS`（默认 180000）env 解析（非法值抛错）；启动心跳并纳入 `stopDevWorker` 关停序列；ready 日志增 `heartbeat: "enabled"` 字段；profile-build 队列 handler 调 `handleProfileBuildTask` 时传 `lease: { ttlMs, renewMs, owner: workerId }`。
3. `profile-build-handler.ts`：
   - `HandleProfileBuildTaskInput` 增可选 `lease?: { ttlMs: number; renewMs: number; owner: string }`；
   - `markProfileBuildStarted` 调用带 `leaseTtlMs/leaseOwner`；返回 `alreadyTerminal === true` 时直接 `return { started, skippedReason: "run_already_terminal" }`（`HandleProfileBuildTaskResult["skippedReason"]` union 增该值），不写任何后续状态；
   - started 成功且 lease 存在时启动续租 interval（`renewProfileBuildRunLease`，返回 `"lost"` → 停止续租 + JSON 日志 event `profile_build_lease_lost`；续租异常同样只日志），**try/finally 保证 handler 退出（成功/抛错）时 clearInterval**。
4. `queue-runtime.test.ts`（真实 Redis + Postgres，沿用既有隔离模式）：
   - 心跳：`startWorkerHeartbeat` 首轮后表中有行且 `isWorkerQueueHealthy` true；`stop()` 后行被删除；
   - terminal-skip：对手工置 failed 的 run 投 `handleProfileBuildTask`（可复用既有 provider stub 边界）→ 返回 `skippedReason: "run_already_terminal"`，无新增 step/toolcall/provider 调用；
   - lease：handler 运行期间 run 行 lease_expires_at 非空；把 run 手工置 failed 后续租返回 lost（直接测 repository 亦可，但至少覆盖 handler 的 finally 清理——interval 泄漏会让 vitest 挂住，测试自然兜底）。
5. `README.md` 同步（新文件、心跳/lease 行为、env 表）。

**验收**: `pnpm --filter @persona-memory/worker worker:check` 全绿（需要本地 Postgres+Redis docker 在跑）；`pnpm typecheck && pnpm lint && git diff --check`。

---

## S6 — apps/web：queued 停留告警 + 失败码文案 + 503 渲染

**依赖**: S3（错误码常量）。**可并行**: 与 S2/S4/S5 并行。

**涉及文件**: `apps/web/src/profile/profile-build-explainability.ts`、`apps/web/src/profile/ProfileBuildPage.tsx`、`apps/web/src/i18n/locales/en/profile.json`、`apps/web/src/i18n/locales/zh/profile.json`、`apps/web/src/profile/ProfileBuildPage.test.tsx`、`apps/web/README.md`。

**实现要点**:
1. `profile-build-explainability.ts` 新增（含注释说明 createdAt 基准裁决——恢复轮询旧 run 时立即如实告警）：
   - `export const profileBuildQueuedOverdueThresholdMs = 60_000;`
   - `export function isProfileBuildRunQueuedOverdue(createdAt: string, nowMs: number, thresholdMs: number = profileBuildQueuedOverdueThresholdMs): boolean`（status 判定留给调用方；内部 `Date.parse` 失败返回 false）；
   - `export function selectRunFailureCode(resultSummary: Record<string, unknown>): string | undefined`（窄化模式对照同文件 `selectAgentRunSummary:137`）。
2. `ProfileBuildPage.tsx` 的 `BuildRunOutcomeBanner`（`:925`）：
   - queued 分支：`isProfileBuildRunQueuedOverdue(detail.run.createdAt, Date.now())` 为 true 时改用 `t("build.outcome.queuedOverdueTitle")` / `t("build.outcome.queuedOverdueBody")` 并切换 warning 配色（amber 边框/文字，参照 `noticePanelSx` + `rgba(245,158,11,...)` 的既有用法）；2s 轮询每次 setState 已触发重渲染，**不加额外 timer**；
   - failed 分支：`selectRunFailureCode(detail.run.resultSummary)` 为 `profileBuildWorkerUnavailableErrorCode` → body 用 `t("build.outcome.failedWorkerUnavailableBody")`；为 `profileBuildRunLeaseExpiredErrorCode` → `t("build.outcome.failedLeaseExpiredBody")`；其余维持 `failedBody`（常量从 `@persona-memory/contracts` 导入，不写字面量）；
   - action error 渲染（`:252-261`）：`actionError.errorCode === profileBuildWorkerUnavailableErrorCode` 时 message 换 `t("build.errors.workerUnavailable")`。
3. i18n（en/zh 同步，示例 en / zh）：
   - `build.outcome.queuedOverdueTitle`: "Build queued longer than expected" / "构建排队超出预期"
   - `build.outcome.queuedOverdueBody`: "The run has been waiting for worker execution beyond the expected window. The build service may not be running; it will be marked failed automatically if no worker picks it up." / "运行等待 worker 执行的时间已超出预期。构建服务可能未运行；若持续无 worker 接手，该运行将被自动标记为失败。"
   - `build.outcome.failedWorkerUnavailableBody`: "The build service did not pick up this run and it was marked failed automatically. Start the worker process and trigger a new build." / "构建服务未接手此运行，已被自动标记为失败。请启动 worker 进程后重新发起构建。"
   - `build.outcome.failedLeaseExpiredBody`: "The worker executing this run stopped responding and the run was reclaimed as failed. Trigger a new build after the worker is restored." / "执行此运行的 worker 停止响应，该运行已被回收并标记为失败。worker 恢复后请重新发起构建。"
   - `build.errors.workerUnavailable`: "The build service is not running, so the request was rejected. Start the worker process and retry." / "构建服务未运行，请求已被拒绝。请启动 worker 进程后重试。"
   - 术语对齐现有 zh 文件（"worker"/"构建"/"运行" 的既有译法，见 `zh/profile.json:218-233`）。
4. 测试：`isProfileBuildRunQueuedOverdue` / `selectRunFailureCode` 纯函数用例；`ProfileBuildPage.test.tsx` 增：queued + createdAt 拨老 → overdue 文案渲染；queued + 新鲜 createdAt → 原 queuedTitle；failed + resultSummary.failureCode=WORKER_UNAVAILABLE → 专属 body；503 actionError → 本地化 message（跟随该文件既有渲染测试模式；时间可通过传入旧 createdAt 字符串驱动，不 mock 时钟）。
5. `README.md` 同步。

**验收**: web 测试走仓库根 vitest（apps/web 无独立 test script）：`pnpm test -- apps/web/src/profile` 全绿；`pnpm typecheck && pnpm lint && git diff --check`（lint 含 jsx-no-literals 棘轮）。

---

## S7 — 端到端验证 + Postman + 文档收口（依赖 S1–S6 全部合入）

**涉及文件**: `docs/core/testing/postman/version/{YYYYMMDDHHmm}-profile-build-lifecycle-guard.json`（新建，从 `root.json` 复制后增补，**不改 root.json**）、`docs/core/architecture/modules/personaBuild.md`、本任务目录下浏览器验证证据。

**步骤**:
1. **托管启动**：`pnpm local:dev:start`（或 test:restart），`pgrep -fl dev-worker` 确认单 worker 父子对；确认 `.env.local` provider 可用（构建会真调 provider）。
2. **Playwright 全链路**（测试用户 f36meng@gmail.com，选一个 sources ready + binding 齐全的 workspace）：
   a. 停 worker（kill dev-worker 进程）→ 等 ≥45s → Profile Build 页点 Start → 断言 503 错误横幅渲染 `build.errors.workerUnavailable` 本地化文案（en、zh 各截图一次）；
   b. 起 worker → 等首个心跳 → 点 Start（201）→ **立即杀 worker**（此时心跳仍新鲜、POST 已被接受、outbox 停 pending）→ 60s 后断言 queued overdue 警示态 → 继续等到 ~2.5min（120s 超时 + ≤30s sweep）→ 断言 failed 态渲染 WORKER_UNAVAILABLE 专属 body；DB 复核：run failed + `result_summary.failureCode='WORKER_UNAVAILABLE'` + outbox failed_final；
   c. 恢复 worker → 观察 ≥1 个 publisher/consumer 周期 → DB 断言该 failed run 无新 provider_traces、状态不变（补跑防御）→ 再点 Start → 201 且新 run 正常推进（或至少进入 running）。
   证据（截图 + 网络记录要点）存 `docs/feat/086-profile-build-run-lifecycle-guard/`（原 draft 工作区，已归类）。
3. **Postman**：复制 root.json 到 `version/{YYYYMMDDHHmm}-profile-build-lifecycle-guard.json`，增补：POST /profile-builds 503（worker 停）断言 `error.code=WORKER_UNAVAILABLE`；POST 201（worker 在）；GET trace detail 对 failed run 断言 `run.status=failed` 且 `run.resultSummary.failureCode=WORKER_UNAVAILABLE`；POST 409 单飞行回归。变量只用 `baseUrl/workspaceId/...` 泛型形式，无密钥。
4. **文档**：`personaBuild.md` 增「run 生命周期监护（2026-07-10 起）」节：两条超时规则、lease、健康门、错误码、env 表、与单飞行的关系（僵尸 run 解锁）；复核 S1–S6 各 README 是否已同步（缺则补）。
5. **总门**：仓库根 `pnpm typecheck && pnpm test && pnpm lint && git diff --check`；`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"` 扫本任务新增实现文件并逐条解释（允许的仅测试内真外部边界）。

**验收**: 上述全部通过；向主会话回报偏差清单（含任何跳过的浏览器步骤及原因）。

---

## 并行调度建议（主会话派单用）

```
wave 1: S1(db schema)  ‖  S3(contracts)
wave 2: S2(db lifecycle) ‖ S6(web)          ← S2 等 S1；S6 等 S3
wave 3: S4(api) ‖ S5(worker)                 ← 均等 S1+S2+S3
wave 4: S7(e2e/postman/docs)                 ← 等全部
```
文件域两两不相交的组合：{S1,S3}、{S2,S6}、{S4,S5,S6 尾段}——同 wave 可直接并发派 executor，无需 worktree 隔离；若把 S2 与 S1 合并派单则需同一 executor 串行完成。
