# Profile Build 状态机监护（run lifecycle guard）技术方案

- Status: 定稿并已实施（2026-07-10；085 诊断 §6 P1 建议的姊妹篇；实施与验收见同目录 report.md）
- Scope: queued 超时监护、running lease、前端 queued 停留告警与失败态渲染、POST /profile-builds 前置健康门
- Out of scope: cancelled run 的可见性 UX（085 §7.1 顺带观察，另立任务）、chat-response / persona-embedding 队列的同类监护（结构相同，可后续复用本机制）
- 源文档: `docs/fix/085-profile-build-run-idle-diagnosis/analysis.md`
- 执行计划: 同目录 `GOAL.md`

## 0. 现状勘查结论（基于分支 0707_v12_s1 工作树）

| 事实 | 锚点 |
|---|---|
| API 进程只有 pg 依赖，**无 ioredis/bullmq**；无任何 Redis 连接 | `apps/api/package.json` |
| `POST /profile-builds` 事务写 run(queued)+7 steps+outbox(pending) 后 201；queued→running 唯一写入方是 worker 的 `markProfileBuildStarted` | `packages/db/src/profile-build-repository.ts:533`、`:555` |
| P0 单飞行已落地：部分唯一索引 `profile_build_runs_workspace_single_flight_idx`（0013 迁移 + 0000 镜像）+ 事务内预检 `assertNoInFlightProfileBuildRun` + 23505 映射 | `packages/db/src/schema.ts:215-218`、`profile-build-repository.ts:3235`、`:3254`；`migrations/0013_profile_build_single_flight.sql` |
| **推论：僵尸 queued/running run 现在会永久占住单飞行锁**——worker 缺失时不仅当前 run 卡死，后续所有 POST 都 409。监护不再只是可观测性问题，而是解锁正确性问题 | 同上 |
| `markProfileBuildRunFailed` 仅由 BullMQ 重试耗尽回调触发（`onJobExhausted`），failureCode 写入 `result_summary.failureCode`；未投递则永不触发 | `profile-build-repository.ts:1387-1437`、`apps/worker/src/dev-worker.ts:104-117` |
| `markRunRunning` 是 `CASE WHEN status='queued'` 乐观守卫，但对 terminal run 仍返回原行并继续 handler 流程（依赖下游 `prepareProfileExtractionInput` 的 running 检查兜住） | `profile-build-repository.ts:1545-1574`、`:579` |
| `updateProfileBuildRunFinalStatus` **无 status 守卫**——可把 failed 行覆写为 completed（lease 回收竞态的关键缺口） | `profile-build-repository.ts:2587-2618` |
| outbox publisher：`claimPublishable` SKIP LOCKED 抢占 pending/failed_retryable → publishing → sent；`markSent` 无谓词 | `apps/worker/src/outbox-repository.ts:59-94` |
| worker 已有 `pingRedis()` 与 readiness 采集，可复用于心跳 gating | `apps/worker/src/bullmq-task-client.ts:87`、`apps/worker/src/readiness.ts:12` |
| API 已有 `/api/system/health`、`/api/system/ready`（静态 checks，无活性探测）；`local-dev.ts` 的 `worker_redis=... queues=...` 是 worker 进程内 CLI 输出，API 拿不到 | `apps/api/src/routes/system.ts`、`packages/local-dev/src/local-dev.ts` |
| chat transcript import 路径也创建 profile build run + 同形 outbox 行（`queue_name='profile-build'`、payload 携带 `profileBuildRunId`），监护谓词按表匹配即可同时覆盖两条触发路径 | `packages/db/src/agent-chat-transcript-import-repository.ts:819`、`:947-955` |
| 前端 2s 轮询 trace detail；queued 分支渲染静态 `build.outcome.queuedTitle/Body`；failed 分支渲染通用文案，不读 failureCode；run DTO 已含 `createdAt` | `apps/web/src/profile/ProfileBuildPage.tsx:149-187`、`:925-946`；`packages/contracts/src/profile-build.ts:178-193` |
| DB/worker/API 测试均为真实 Postgres（隔离 schema + 0000 evergreen bootstrap）与真实 Redis（隔离 keyPrefix），无内部 mock | `packages/db/src/profile-build-repository.test.ts:1-58`、`apps/worker/src/queue-runtime.test.ts:43-50` |
| 迁移纪律：增量迁移 000N + 同步镜像进 0000 bootstrap（0006/0011/0013 惯例，迁移文件头注释写明） | `migrations/0013_profile_build_single_flight.sql` |

## 1. 总体设计

一句话：**worker 定期把「自己活着且 Redis 可达」写成 Postgres 心跳；run 行携带 lease；API 进程内一个 sweeper 用纯 SQL 原子谓词把超时 queued 与 lease 过期 running 收敛为 failed 并终结对应 outbox；POST 前置心跳新鲜度健康门；前端按 createdAt 判定 queued 停留超时并渲染典型失败码文案。**

数据流（新增部分加粗）：

```
POST /profile-builds ──► service: ①**inline reconcile（清 stale run）** ②**health gate（心跳新鲜度，否则 503 WORKER_UNAVAILABLE）** ③startProfileBuild(原有)
API 进程 ──► **sweeper interval（默认 30s）** ──► repository.expireStalledProfileBuildRuns()
worker 进程 ──► **heartbeat interval（默认 15s，先 pingRedis 成功才写）** ──► worker_heartbeats 表
worker profile-build handler ──► markProfileBuildStarted（**同时取得 lease**）──► **lease renewal interval（默认 30s）** ──► 完成/失败时停止
前端 2s 轮询 ──► queued 且 age(createdAt) > 60s ──► **警示态文案**；failed 且 failureCode ∈ {WORKER_UNAVAILABLE, RUN_LEASE_EXPIRED} ──► **专属文案**
```

## 2. 逐条裁决

### D1 惰性判定 vs sweeper → **API 进程内 sweeper + POST 内联 reconcile；Trace GET 保持只读**

- worker 缺失是目标故障模式 → 判定必须在 worker 之外的常驻进程，即 API（题设已排除 worker 内 sweeper）。
- 惰性读路径判定被否决：`GET /trace/profile-build/:id` 属 Trace Console，ADR-007 裁决其只读（route 注释即「without creating product rows」，`apps/api/src/routes/trace-console.ts:90`）；GET 带状态突变破坏该边界。
- 纯惰性还有第二个缺口：无人打开页面时僵尸 run 永不收敛，而 P0 单飞行索引会让它**永久堵死后续 POST**。sweeper 不依赖浏览器在场。
- POST 内联 reconcile 是补充而非替代：用户点击 Start 时先清 stale run 再做单飞行预检，避免「上一个 run 因 worker 死而卡死 → 新 POST 永远 409」的死锁；同时消除对 sweeper 首轮时序的依赖。POST 是 mutation 路由，副作用合法。
- 归属层：**判定/回收 SQL 归 repository（packages/db，事务 + 原子谓词 UPDATE）；调度（interval）归 API 进程 runtime-services；service 只做编排**。多 API 实例并发 sweep 安全（谓词 UPDATE 幂等，行锁串行化）。

### D2 queued 超时规则 → **复合谓词，防 backlog 误报**

单纯「queued 超过 2min 即 fail」会误杀合法场景：worker 存活但正在构建另一 workspace 的 run（单飞行是 per-workspace 的，跨 workspace 可排队；单次构建含多次 LLM 调用，数分钟很正常）。因此拆成两条规则，同一事务执行：

- **Q1（未投递超时）**：`status='queued' AND created_at < now()-T_q` **且**对应 outbox 行（`queue_name='profile-build' AND payload->>'profileBuildRunId'=run.id`，兼容两条触发路径）仍处 `('pending','failed_retryable')` → run 置 failed（`failureCode=WORKER_UNAVAILABLE`），**同事务**把该 outbox 行置 `failed_final`（`last_error_redacted` 注明 watchdog 终结），杜绝 worker 重启补跑（085 §TL;DR 风险）。事务内先原子抢占 outbox 行（谓词 UPDATE RETURNING），抢到才 fail run——若 publisher 已把行置 `publishing/sent`，说明 worker 进程在场，交还给正常链路。
- **Q2（已投递但 worker 消失）**：`status='queued' AND created_at < now()-T_q` **且** `NOT EXISTS`（`worker_heartbeats` 中 `last_seen_at >= now()-F` 且 queues 含 `profile-build` 的行）→ run 置 failed（`WORKER_UNAVAILABLE`）。覆盖「outbox 已 sent、job 躺在 Redis、worker 死于消费前」。此时 outbox 行若仍 pending 一并终结；若已 sent 保留真实状态（sent 行不会被 publisher 重发；Redis 里的滞留 job 由 D5 的 terminal-skip 消化）。
- queued + outbox sent + 心跳新鲜 → 合法 backlog，**不动**。这是防误报的关键分支。
- 超时基准用 `run.created_at`（与 outbox 同事务写入，无漂移）。步骤置 failed 复用 `markProfileBuildRunFailed` 的步骤 UPDATE 形状（`profile-build-repository.ts:1420-1427`）。

### D3 running lease → **run 行内列 + worker 定时器续租 + 与 D2 共用 sweeper 回收**

- **存储：`profile_build_runs` 加列** `lease_expires_at timestamptz NULL`、`lease_owner text NULL`。独立 lease 表被否决：单飞行保证每 workspace 至多一行 in-flight，行内列使回收谓词最简（`status='running' AND lease_expires_at < now()`），无 join、无生命周期同步。lease 字段**不进 DTO**（运营内态；行 mapper 显式列名，新列天然不泄漏，契约零改动）。
- **心跳写入点：worker 进程 setInterval 定时续租，而非 handler 步骤间**。单步 LLM 调用可达数分钟，步骤间续租必然假过期；LLM 调用是异步 I/O，事件循环空闲，定时器可靠触发。这就是「长构建步骤不被误回收」的机制保证——TTL 与步长解耦。
- 初始 lease 随 `markProfileBuildStarted` 的 UPDATE 一并写入（`lease_expires_at = now()+TTL, lease_owner=$owner`）；续租为新 repository 方法 `renewProfileBuildRunLease`（`UPDATE ... SET lease_expires_at=now()+TTL WHERE workspace_id=$1 AND id=$2 AND status='running'`，返回 `renewed|lost`）。返回 `lost` 时停止续租并打日志（终局正确性由 D6 的终态写守卫兜底，不强行中断进行中的 LLM 调用——罕见双执行浪费一次 provider 成本，换取不侵入抽取服务内部）。
- **回收判定方与 D2 共用同一 sweeper reconcile**（一个机制两条规则）→ `failureCode=RUN_LEASE_EXPIRED`。该场景 outbox 行已是 sent，保持不动（sent 不会重发）；BullMQ stalled-job 重投由 terminal-skip 消化。
- 兜底：`status='running' AND lease_expires_at IS NULL AND updated_at < now()-30min` 也回收（迁移前遗留/异常路径写入的无租约 running 行）。
- **阈值关系**：续租间隔 30s，TTL 180s = 6 个续租周期的容忍（GC 停顿/CPU 饥饿不误杀）；sweeper 只比较存储的 `lease_expires_at`，不需要跨进程约定 TTL。

### D4 错误码与契约 → **两个契约常量；failureCode 走既有 result_summary 通道；DTO 零变更**

- `packages/contracts/src/profile-build.ts` 在 `profileBuildRunConflictErrorCode` 旁新增：
  - `profileBuildWorkerUnavailableErrorCode = "WORKER_UNAVAILABLE"`——双语义复用：POST 503 envelope 的 `error.code`，以及 queued 超时 fail 的 `result_summary.failureCode`（同一故障「worker 不在」的两个观测面，共码降低理解成本）；
  - `profileBuildRunLeaseExpiredErrorCode = "RUN_LEASE_EXPIRED"`——running lease 回收的 `failureCode`。
- 失败载荷不新增 envelope 结构：沿用 `markProfileBuildRunFailed` 已建立的 `result_summary.failureCode` 形状（worker 耗尽路径同款），trace detail DTO 的 `resultSummary: z.record` 原样透传，前端加 selector 读取。API 503 沿用 `ApiError` envelope（`apps/api/src/errors.ts:9`）。
- DB 迁移：**需要**（见 D9 汇总）；DTO schema：**不需要**（strict object 不加字段）。

### D5 失败置态与 outbox / 补跑一致性 → **Q1 同事务终结 outbox + markProfileBuildStarted terminal-skip**

三条潜在补跑路径及其闭合：

| 补跑路径 | 闭合机制 |
|---|---|
| pending outbox 在 worker 重启后被 publisher 重发 | Q1 同事务 `failed_final`（原子抢占，见 D2） |
| 已 sent 的 job 滞留 Redis，worker 重启后消费 | `markProfileBuildStarted` terminal-skip（下） |
| worker 被杀导致 BullMQ stalled-job 重投 | 同上 |

**terminal-skip**：`markRunRunning` 的 UPDATE 加 `AND status IN ('queued','running')` 守卫；0 行时回读 run——terminal（failed/cancelled/completed*）则 `markProfileBuildStarted` 返回 `{ run, steps: [], workflowToolCalls: [], alreadyTerminal: true }`（不写 started step、不写 skeleton toolcall）；不存在则维持 `PROFILE_BUILD_RUN_NOT_FOUND`。handler 检查 `alreadyTerminal` 后直接返回 `skippedReason: "run_already_terminal"`，job 正常完成（不重试、不触发 onJobExhausted）。现状依赖 `prepareProfileExtractionInput` 的 running 检查兜底会 (a) 给 failed run 写 step 行，(b) 以 WorkerFinalInvariantError 收场污染 worker_runs——terminal-skip 两个都修掉。

### D6 竞态分析 → **全部收敛为「带 status 谓词的原子 UPDATE + Postgres 行锁串行化」**

| 竞态 | 结局 |
|---|---|
| sweeper fail queued vs worker 同时 `markRunRunning` | 双方都是谓词 UPDATE，行锁串行化：sweeper 先到 → markRunRunning 0 行 → terminal-skip；worker 先到（running）→ sweeper 的 queued 谓词不再命中 |
| sweeper Q1 抢占 outbox vs publisher `claimPublishable` | Q1 谓词只匹配 pending/failed_retryable；publisher 已置 publishing 则 Q1 不命中该行 → 该 run 本轮不按 Q1 fail（publisher 在场即 worker 进程在场）。SKIP LOCKED 与谓词 UPDATE 互不死锁 |
| lease 误回收（worker 实际存活）后 worker 完成写终态 | `updateProfileBuildRunFinalStatus` 加守卫 `AND status IN ('queued','running','completed','completed_no_delta','completed_partial')`（显式排除 failed/cancelled），0 行 → 抛 `PROFILE_BUILD_RUN_ALREADY_TERMINAL`（新 repository error code，handler 映射 WorkerFinalInvariantError）→ **整个事务回滚**，persona version/head/blocks 等写入原子撤销，不产生「版本已存但 run failed」的脏态。注意该守卫必须允许 completed→completed_partial 升级（finalize 决策表既有行为，`profile-build-repository.ts:1222-1226`） |
| 同上，finalize 仅写 resultSummary 的分支 | `finalizeProfileBuildTrace`/`savePersonaVersion`/`markProfileBuildRunCompletedNoDelta` 在 `getProfileBuildRun` 后加 `assertRunNotTerminal`（读检查），SQL 守卫作为 TOCTOU 兜底 |
| 多 API 实例并发 sweep | 谓词 UPDATE 幂等；第二个实例 0 行 no-op |
| 心跳读与写并发 | 心跳只是新鲜度读取，无一致性要求 |

### D7 POST 前置健康门 → **worker_heartbeats 表新鲜度（DB-only 信号），不给 API 加 Redis 依赖**

- 实查结论：API 进程无任何 Redis client（D0 表 1 行）。为健康门引入 ioredis 被否决——且 **Redis ping 测的是 Redis 不是 worker**：085 事故恰是 Redis 全绿、worker 缺失，ping 会给出假阳性「健康」。心跳是 worker 活性的直接证据。
- 新表 `worker_heartbeats(id text PK, worker_name text, queues jsonb, last_seen_at timestamptz, created_at timestamptz)`；id 为 worker 实例标识（`{hostname}:{pid}`），upsert。
- worker 心跳循环（默认 15s）：**先 `taskClient.pingRedis()`（复用 `bullmq-task-client.ts:87`）成功才 upsert**——心跳 = 「worker 进程 + 其 Redis 连接」双健康；ping 失败跳过本轮，心跳自然变陈旧 → API 判不健康。启动时先写一次再打 ready 日志；graceful shutdown 删除自身行（健康信号即时翻转）。
- 健康判定（API 读）：存在 `last_seen_at >= now()-F`（F 默认 45s = 3 个心跳周期）且 `queues ? 'profile-build'` 的行。
- **防误报**：心跳是直接活性证据，天然没有「冷启动无历史投递记录」的误报模式（这是否决 outbox 投递延迟信号的原因——新环境零投递史无从计算延迟）。「从未有任何心跳行」= worker 从未启动 = 真不健康，503 正确（这正是 085 的目标故障）。
- 不健康 → `ApiError(503, WORKER_UNAVAILABLE, ...)`。检查放 `ProfileBuildService.startProfileBuild` 开头（inline reconcile 之后、`startProfileBuild` repository 调用之前），依赖注入 `WorkerHeartbeatRepository` + 阈值。
- 测试注意：API 集成测试对 POST 路由的既有用例需在隔离 schema 里**种一行新鲜心跳**（数据准备，非 mock——worker 进程本就不在 API 测试边界内）；另补 503 用例（不种心跳）。

### D8 前端 → **createdAt 基准 + 60s 阈值 + failureCode 专属文案**

- **时间基准裁决：`run.createdAt`（服务器时刻）对比客户端 now，而非轮询起点。** 理由：恢复轮询一个 10 分钟前创建、仍 queued 的旧 run 时，createdAt 基准**立即**如实告警（该 run 确实排队超限）；轮询起点基准会再白等 60s 才告警——这才是题设担心的「告警失真」。时钟偏移风险接受（本地部署 + 60s 粗粒度阈值；且告警是提示性 UI 非状态机输入）。
- 阈值 60s，代码常量 `profileBuildQueuedOverdueThresholdMs`（前端无需 env；后端 2min fail 是权威出口，前端 60s 只是先行提示，两级阈值刻意错开）。
- 判定为纯函数 `isProfileBuildRunQueuedOverdue(createdAtIso, nowMs, thresholdMs)` 放 `profile-build-explainability.ts`（可单测）；2s 轮询每次 `setRunDetailState` 触发重渲染，banner 重算 age，**无需额外 timer**。
- `BuildRunOutcomeBanner` queued 分支：overdue 时切换 warning 边框/文字色并换用 `build.outcome.queuedOverdueTitle/Body`（文案含「排队超出预期，构建服务可能未运行」语义）。
- failed 分支：新 selector `selectRunFailureCode(resultSummary)`（对齐 `selectAgentRunSummary` 的窄化模式，`profile-build-explainability.ts:137`）→ `WORKER_UNAVAILABLE` / `RUN_LEASE_EXPIRED` 时替换 body 为专属文案；其余 failureCode 维持通用 `failedBody`。
- POST 503：`actionError.errorCode === WORKER_UNAVAILABLE` 时 message 替换为 `t("build.errors.workerUnavailable")`（现状渲染服务器英文 message，`ProfileBuildPage.tsx:252-261`）。
- 全部走 `t()`，en/zh 同步补齐（`apps/web/src/i18n/locales/{en,zh}/profile.json` 的 `build.outcome` / `build.errors`）；不新增 JSX 字面量（棘轮已覆盖 profile 模块）。

### D9 配置方式 → **env + 代码默认常量；repository 方法收阈值参数（db 包保持 env-free）**

| 变量 | 进程 | 默认 | 语义 |
|---|---|---|---|
| `PROFILE_BUILD_QUEUED_TIMEOUT_MS` | api | 120000 | Q1/Q2 的 T_q |
| `PROFILE_BUILD_SWEEP_INTERVAL_MS` | api | 30000 | sweeper 周期（启动即跑首轮） |
| `WORKER_HEALTH_FRESHNESS_MS` | api | 45000 | 心跳新鲜窗 F（=3×心跳周期） |
| `WORKER_HEARTBEAT_INTERVAL_MS` | worker | 15000 | 心跳周期 |
| `WORKER_RUN_LEASE_RENEW_MS` | worker | 30000 | 续租周期 |
| `WORKER_RUN_LEASE_TTL_MS` | worker | 180000 | lease TTL（=6×续租周期） |

时序故事：worker 死后 ~45s POST 开始 503；已接受的 queued run 在 120s+≤30s 内被 sweep 为 failed；前端 60s 先亮黄色提示、~2.5min 内转红色失败——三级信号时间上单调递进。

## 3. 各层改动清单

### packages/db
- 迁移 `0014_profile_build_lifecycle_guard.sql`：`ALTER TABLE profile_build_runs ADD COLUMN lease_expires_at timestamptz, ADD COLUMN lease_owner text;` + `CREATE TABLE worker_heartbeats(...)`；按 0006/0011/0013 惯例镜像进 0000 bootstrap；`schema.ts` 同步 drizzle 定义 + `schemaTableNames` + `schema.test.ts`。
- 新 `worker-heartbeat-repository.ts`：`upsertWorkerHeartbeat({id, workerName, queues})`、`deleteWorkerHeartbeat(id)`、`isWorkerQueueHealthy({queueName, freshnessMs})`；`index.ts` + `package.json.exports` 增导出。
- `profile-build-repository.ts`：
  - `expireStalledProfileBuildRuns({queuedTimeoutMs, heartbeatFreshnessMs, legacyRunningTimeoutMs?}) → ExpiredProfileBuildRun[]`（单事务：Q1 outbox 抢占→fail run；Q2 心跳陈旧→fail run + 顺带终结 pending outbox；lease 过期/遗留 NULL lease running→fail run；每个 fail 复用步骤置 failed 形状；RETURNING 供调用方日志）；
  - `renewProfileBuildRunLease({workspaceId, profileBuildRunId, leaseTtlMs, leaseOwner}) → "renewed"|"lost"`；
  - `markProfileBuildStarted` 输入扩展 `{leaseTtlMs?, leaseOwner?}`、terminal-skip（D5）；
  - `updateProfileBuildRunFinalStatus` status 守卫 + `PROFILE_BUILD_RUN_ALREADY_TERMINAL` error code + 三处 `assertRunNotTerminal`（D6）。

### packages/contracts
- `profile-build.ts`：两个错误码常量（D4）；`contracts.test.ts` 断言。

### apps/api
- `profile-build-service.ts`：注入 `workerHeartbeatRepository` + 阈值；`startProfileBuild` 前置 inline reconcile + health gate（503）。
- 新 `profile-build-run-sweeper.ts`：`startProfileBuildRunSweeper({profileBuildRepository, intervalMs, queuedTimeoutMs, heartbeatFreshnessMs, log}) → {stop()}`（启动即跑首轮；单飞行防重入 flag，同 `dev-worker.ts:227` 的 publisher 模式）。
- `runtime-services.ts`：构建 heartbeat repository、解析 env 阈值、启动 sweeper、`close()` 停止；readiness checks 增 `postgres-worker-heartbeat-repository`、`profile-build-run-sweeper` 两项。
- `api.test.ts`：503 门、心跳种子后 201、stale queued run 被 POST 内联 reconcile 收敛等用例。

### apps/worker
- 新 `worker-heartbeat.ts`：`startWorkerHeartbeat({repository, taskClient, workerId, queues, intervalMs}) → {stop()}`（ping 成功才 upsert；stop 时删行）。
- `dev-worker.ts`：启动/停止心跳；profile-build 队列 handler 传 lease 参数。
- `profile-build-handler.ts`：`markProfileBuildStarted` 带 lease 输入；`alreadyTerminal` → `skippedReason: "run_already_terminal"`；try/finally 包裹续租 interval（lost 即停 + 日志）。
- `queue-runtime.test.ts`：心跳循环、lease 续租/lost、terminal-skip 用例。

### apps/web
- `profile-build-explainability.ts`：`profileBuildQueuedOverdueThresholdMs`、`isProfileBuildRunQueuedOverdue`、`selectRunFailureCode`。
- `ProfileBuildPage.tsx`：queued overdue 警示态、failed failureCode 文案、503 action error 文案。
- `i18n/locales/{en,zh}/profile.json`：`build.outcome.queuedOverdueTitle/Body`、`build.outcome.failedWorkerUnavailableBody`、`build.outcome.failedLeaseExpiredBody`、`build.errors.workerUnavailable`。
- `ProfileBuildPage.test.tsx` / `profile-build-explainability` 相关测试。

### 文档与资产
- 五个模块 README（api/worker/web/db/contracts）+ `docs/core/architecture/modules/personaBuild.md` 增「run 生命周期监护」节。
- Postman：复制 `docs/core/testing/postman/root.json` → `version/{YYYYMMDDHHmm}-profile-build-lifecycle-guard.json`，增补 503 健康门、心跳在场 201、failed run（WORKER_UNAVAILABLE）trace 读取、409 单飞行回归四类 smoke。

## 4. 测试与验证策略

- **单元/集成（无内部 mock）**：db 测试用真实 Postgres 隔离 schema；时间谓词通过**插入过去时刻的 created_at/lease_expires_at/last_seen_at 行**驱动（操纵存量时间戳是数据准备，不 mock 时钟）。worker 测试用真实 Redis 隔离 keyPrefix。API 测试种心跳行 = 数据准备（worker 进程不在 API 测试边界内）。
- **浏览器验证（DoD）**，Playwright，全链路复现脚本：
  1. 停 worker → Start 按钮 POST → 503 → 页面渲染 WORKER_UNAVAILABLE 本地化错误（en/zh 各一截图）；
  2. 起 worker → 点 Start（201）→ **立刻杀 worker**（心跳还有 ≤45s 新鲜期所以 POST 已被接受，outbox 停在 pending）→ 60s 后页面出现 queued 超时警示态 → ~2.5min 内 sweeper 置 failed → 页面渲染 WORKER_UNAVAILABLE 失败态文案；
  3. 恢复 worker → 确认 failed run 不被补跑（无新 provider trace、run 状态不变）、新 POST 恢复 201。
- **门槛**：`pnpm typecheck` / `pnpm test` / `pnpm lint` / `git diff --check`；rg 扫 TODO/FIXME/stub/placeholder/mock/fake/dummy。

## 5. 被否决的备选（一句话理由）

| 备选 | 否决理由 |
|---|---|
| Trace GET 读路径惰性判定置 failed | 破坏 ADR-007 Trace Console 只读边界；且无人轮询时不收敛，僵尸 run 永久占单飞行锁 |
| sweeper 放 worker 进程 | 失效于目标故障模式「worker 缺失」（题设明示） |
| API 直连 Redis ping 作健康门 | 测的是 Redis 不是 worker；085 恰是 Redis 绿、worker 缺失的假阳性场景；还引入新依赖 |
| outbox 投递延迟统计作健康信号 | 冷启动无投递史必然误报（题设点名的误报模式） |
| 独立 lease 表 | 单飞行下行内列谓词最简，独立表徒增 join 与同步复杂度 |
| handler 步骤间写心跳/续租 | 单步 LLM 调用数分钟，必然假过期；定时器续租使 TTL 与步长解耦 |
| lease lost 时强行 abort 进行中的抽取 | 需侵入抽取服务内部传播取消信号；终态写守卫已保证正确性，罕见双执行仅浪费一次 provider 调用 |
| 前端以轮询起点计 queued 停留 | 恢复轮询旧 run 时低报 60s，正是题设要避免的失真 |
| queued 超时只看 age 不看 outbox/心跳 | 跨 workspace backlog（worker 忙于别的构建）会被误杀 |
| 软幂等（POST 返回既有 run）代替 503 | P0 已裁决 409 语义；本任务不重开 |

## 6. 风险与未决

1. **时序参数是经验值**：120s/180s/45s 未经生产验证；已全部 env 化，坏了改配置不改代码。
2. **心跳表是新的共享写入点**：worker 每 15s 一次 upsert，量级可忽略；但若未来多 worker 实例，`isWorkerQueueHealthy` 的「任一新鲜行」语义已兼容。
3. **误回收的残余窗口**：worker 存活但 Postgres 不可达 >180s → lease 过期被回收，worker 恢复后终态写被守卫拒绝、事务回滚、job 以 invariant 失败收场——run failed（RUN_LEASE_EXPIRED）成为最终事实，构建成果丢弃。可接受：Postgres 不可达 3 分钟本身已是更大事故。
4. **chat-response / persona-embedding 队列未覆盖**：同样存在 queued 吸收态（幅度更小，chat 有自己的 pending 反馈）。本机制的心跳表与 sweeper 模式可直接复用，留作后续项。
5. **api.test.ts 既有 POST 用例需要批量补心跳种子**：改动面可能比预期大（该文件 4000+ 行）；GOAL 中已把「先 rg 清点所有 POST /profile-builds 用例」写进切片指令。
6. **local-dev 托管序列**：worker 现在多一个心跳循环与关停删行，`test:restart` 中断路径（已知运维坑）可能留下陈旧心跳行——freshness 窗口天然自愈（45s 后过期），无需清理逻辑。
