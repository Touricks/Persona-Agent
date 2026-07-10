---
type: feat
scope: personaBuild
layers: [db,contracts,api,worker,web]
status: completed
date: 2026-07-10
---

# Profile Build run 生命周期监护（run lifecycle guard）— 实施与验收报告

- Date: 2026-07-10
- Status: 实施 + 验收完成
- 设计真值: 同目录 [design.md](design.md)（裁决 D1–D9）；执行计划 [GOAL.md](GOAL.md)（切片 S1–S7）
- 前置诊断与 P0: `docs/fix/085-profile-build-run-idle-diagnosis/analysis.md`（idle 诊断）与同目录 `implementation.md`（workspace 单飞行 P0）
- 信息分级: 本报告区分 **已验证事实**（reviewer 独立复核，或本报告作者 reporter 亲自只读复核）、**executor 自报**（未独立复核）、**未验证/遗留**，逐处标注。本任务的实施结论几乎全部经 reviewer 独立复核，如实标注。

## TL;DR

针对 085 诊断 §6 的 P1 建议，落地 Profile Build run 生命周期监护：worker 每 15s ping Redis 成功后把活性写进 `worker_heartbeats` 心跳表；run 行携带 lease 由 worker 定时续租；API 进程内一个 30s sweeper 用纯 SQL 原子谓词把「未投递/心跳陈旧的超时 queued」与「lease 过期的僵尸 running」收敛为 `failed` 并同事务终结对应 outbox；`POST /profile-builds` 前置心跳新鲜度健康门（不健康 503）+ 内联 reconcile；前端按 `createdAt` 判 queued 停留超 60s 亮 amber 告警，并对两个失败码渲染专属文案。**reviewer 独立复核 pass**：四 gate（typecheck/test/lint/git diff --check）亲自重跑全绿，十项设计落点逐条 pass（含头号项 Q1 事务顺序），五条 executor 自报偏差全部 accept，并亲自重跑 503 门（zh 文案渲染、零 run 创建）。E2E 实测未改任何阈值、以真实时序跑出三段证据（503 en/zh、queued-overdue→WORKER_UNAVAILABLE 补跑防御、RUN_LEASE_EXPIRED 回收）。已知遗留两项（非阻塞）：chat-response / persona-embedding 队列未覆盖同类监护（另立任务）；`worker_heartbeats` 历史陈旧行由 freshness 窗口自愈、不主动清理。

---

## 1. 背景与与 P0 的关系

085 诊断（analysis.md）用运行时实证确认：worker 缺失时 `POST /profile-builds` 仍返回 201，run 停在 `queued` 是**无出口的吸收态**；`running` 同样无 lease/心跳/超时回收，僵尸 running 会被前端无限轮询。诊断 §6 分级给出 P0（后端触发幂等）与 P1（queued 超时监护 / running lease / 前端排队超时提示 / POST 前置健康门）两组建议。

P0（`docs/fix/085-profile-build-run-idle-diagnosis/implementation.md`）已先行落地：**workspace 单飞行**——部分唯一索引 `profile_build_runs_workspace_single_flight_idx ON profile_build_runs(workspace_id) WHERE status IN ('queued','running')` + 事务内预检 + 23505 兜底，重复触发返回 409。

**本任务是单飞行的正确性配套，而非单纯可观测性**（关键叙事，已由 reviewer 确认为头号设计落点 pass）：P0 的部分唯一索引让 worker 缺失时的僵尸 `queued`/`running` run **永久占住 workspace 锁**，堵死后续所有 POST。生命周期监护把僵尸 run 收敛为 `failed`——run 一旦置 `failed` 即退出部分唯一索引的谓词（`status IN ('queued','running')`）、workspace 锁释放、后续 POST 恢复可用。因此监护不再只是「让用户看得见」，而是「让系统自我解锁」。三级信号在时间上单调递进：worker 死后 ~45s 起 POST 开始 503；已接受的 queued run 在 120s+≤30s 内被 sweep 为 failed；前端 60s 先亮黄色提示、~2.5min 内转红色失败。

## 2. 各层实施内容（按切片）

> 以下每个切片的「文件改动」为 executor 自报的落地清单；本报告作者已通过只读 `grep`/`sed`/`Read` 核对关键文件、迁移正文、跨文件原语引用与新文件确实存在（见 §7 的 reporter 只读复核）。测试通过与否的判定归入 §4。

### S1 — packages/db：schema/迁移 + worker 心跳 repository

- 新迁移 `packages/db/migrations/0014_profile_build_lifecycle_guard.sql`：`ALTER TABLE profile_build_runs ADD COLUMN lease_expires_at timestamptz, ADD COLUMN lease_owner text;` + `CREATE TABLE worker_heartbeats (id text PK, worker_name text, queues jsonb, last_seen_at timestamptz, created_at timestamptz)`；文件头注释说明 lease 列不进任何 DTO mapper（行 mapper 显式列名，新列天然不泄漏）与心跳表语义（每实例 `{hostname}:{pid}` 每 ~15s upsert）。**已由 reporter 只读复核**：文件存在且注释正文与设计一致。
- 按 0006/0011/0013 惯例把两列与新表**镜像进 0000 bootstrap**（`0000_persona_memory_v10.sql`）——测试隔离 schema 只跑 0000。
- `schema.ts` 同步 drizzle 定义（两列 + `workerHeartbeats` pgTable + `schemaTableNames`）；`schema.test.ts` 断言。
- 新 `worker-heartbeat-repository.ts`（类 `WorkerHeartbeatRepository`，构造收 `Pool`）：`upsertWorkerHeartbeat`、`deleteWorkerHeartbeat`、`isWorkerQueueHealthy({queueName, freshnessMs})`；`index.ts` + `package.json.exports` 增导出。**新文件已由 reporter 只读确认存在**。
- `worker-heartbeat-repository.test.ts`：真实 Postgres 隔离 schema，时间谓词通过 SQL 改写存量 `last_seen_at`（`interval '2 minutes'`）驱动，**不 mock 时钟**。

### S2 — packages/db：profile-build-repository 生命周期方法

- `expireStalledProfileBuildRuns({queuedTimeoutMs, heartbeatFreshnessMs, legacyRunningTimeoutMs?})` — 单事务三段（**Q1 事务顺序为头号设计落点，reviewer 亲证 pass**）：
  - **Q1（未投递超时）**：先原子抢占超时未投递的 outbox 行（谓词 UPDATE ... RETURNING `payload->>'profileBuildRunId'`，置 `failed_final` + `last_error_redacted='terminated by profile build queued watchdog'`），**抢到才**仅对抢占集执行 run 置 `failed`（`resultSummary.failureCode='WORKER_UNAVAILABLE'`）；publisher 已把 outbox 推进到 `publishing/sent` 则不命中，交还正常链路。**先终结 outbox 再置 run failed** 的顺序是杜绝 worker 重启补跑的关键。
  - **Q2（已投递但 worker 消失）**：`status='queued' AND created_at < now()-Tq AND NOT EXISTS(worker_heartbeats 新鲜且 queues ? 'profile-build')` → run 置 `failed`（同码），顺带终结仍 pending 的 outbox（已 sent 的保留）。
  - **lease 回收**：`status='running' AND (lease_expires_at < now() OR (lease_expires_at IS NULL AND updated_at < now()-legacy))` → `failed`（`RUN_LEASE_EXPIRED`），legacy 默认 30min 兜底遗留无租约 running 行。
  - 被 fail 的 run 复用 `markProfileBuildRunFailed` 的步骤置败形状；阈值一律以毫秒参数注入 SQL，db 包不读 env。
- `renewProfileBuildRunLease({workspaceId, profileBuildRunId, leaseTtlMs, leaseOwner})` → `"renewed"|"lost"`（`WHERE ... AND status='running'`，rowCount 0 → lost）。
- `markProfileBuildStarted` 扩展 `leaseTtlMs?/leaseOwner?` + **terminal-skip**：`markRunRunning` 的 UPDATE 加 `AND status IN ('queued','running')` 守卫并在 SET 写入 lease；0 行回读，terminal 则返回 `{run, steps:[], workflowToolCalls:[], alreadyTerminal:true}`（不写 started step / skeleton toolcall），不存在维持 `PROFILE_BUILD_RUN_NOT_FOUND`。
- **终态写守卫**：`updateProfileBuildRunFinalStatus` WHERE 增 `AND status IN ('queued','running','completed','completed_no_delta','completed_partial')`（显式排除 failed/cancelled，保留 completed→completed_partial 升级），0 行抛新错误码 `PROFILE_BUILD_RUN_ALREADY_TERMINAL`；`finalizeProfileBuildTrace`/`savePersonaVersion`/no-delta 完成路径在读 run 后加 `assertRunNotTerminal` 三处读检查。**reporter 只读确认**：新错误码入 union、`expireStalledProfileBuildRuns`/`renewProfileBuildRunLease`/`assertRunNotTerminal`（三处调用）/`alreadyTerminal` 均在 repository 中。
- 测试沿用既有 helper 与隔离 schema，时间谓词一律 SQL 改写存量 `created_at`/`lease_expires_at`/`last_seen_at`，含 Q1 反例（老 queued + outbox sent + 新鲜心跳 → 不动，防 backlog 误报）与事务回滚验证（failed run 上 `savePersonaVersion` 抛错且无新 commit 行）。

### S3 — packages/contracts：错误码常量

- `profile-build.ts` 新增两个契约常量（**reporter 只读确认字面量**，行 20/23）：`profileBuildWorkerUnavailableErrorCode = "WORKER_UNAVAILABLE"`（POST 503 envelope `error.code` 与 queued 超时 `resultSummary.failureCode` 双语义共码）、`profileBuildRunLeaseExpiredErrorCode = "RUN_LEASE_EXPIRED"`（lease 回收的 `failureCode`）。DTO schema 零变更（strict object 不加字段，lease 列不进 mapper）。`contracts.test.ts` 断言。

### S4 — apps/api：健康门 + 内联 reconcile + sweeper

- `profile-build-service.ts`：注入 `workerHeartbeatRepository` + 阈值；`startProfileBuild` 开头依序 ①`expireStalledProfileBuildRuns`（内联 reconcile，先清 stale run 再做单飞行预检，消除「上一个 run 因 worker 死而卡死 → 新 POST 永远 409」死锁）②`isWorkerQueueHealthy` 为 false → `ApiError(503, WORKER_UNAVAILABLE, ...)` ③原有流程。
- 新 `profile-build-run-sweeper.ts`：`startProfileBuildRunSweeper(...)`（启动即跑首轮 + setInterval + 单飞行防重入 flag，模式对照 outbox publisher；命中 run 以 JSON 行日志 `profile_build_run_expired` 输出；异常捕获不让 interval 挂掉）。**新文件已由 reporter 只读确认存在**。
- `runtime-services.ts`：构建 `WorkerHeartbeatRepository(pool)`、解析三个 env 阈值、启动 sweeper、`close()` 停止；readiness checks 增 `postgres-worker-heartbeat-repository`、`profile-build-run-sweeper`。**reporter 只读确认**这些 wiring 在 runtime-services 中。
- `api.test.ts`：既有 POST 用例批量种新鲜心跳（数据准备，worker 进程本不在 API 测试边界内，非 mock）；新增 503 门用例与「老 queued run 被内联 reconcile 收敛 + 新 POST 201 单飞行解锁」用例。

### S5 — apps/worker：心跳循环 + lease 续租 + terminal-skip

- 新 `worker-heartbeat.ts`：`startWorkerHeartbeat(...)`——每轮先 `taskClient.pingRedis()` 成功才 upsert（心跳=「worker 进程 + 其 Redis 连接」双健康；ping 失败仅日志跳过本轮，心跳自然陈旧翻转健康信号）；启动同步先写一轮；`stop()` 时 clearInterval + 删自身行（best-effort）。**新文件已由 reporter 只读确认存在**。
- `dev-worker.ts`：解析 `WORKER_HEARTBEAT_INTERVAL_MS`(15000)/`WORKER_RUN_LEASE_RENEW_MS`(30000)/`WORKER_RUN_LEASE_TTL_MS`(180000)（**reporter 只读确认三行 env 解析**），启动心跳并纳入关停序列；profile-build handler 传 lease 参数。
- `profile-build-handler.ts`：`skippedReason` union 增 `"run_already_terminal"`（**reporter 只读确认**，行 50/70），`alreadyTerminal===true` 时 `return { started, skippedReason: "run_already_terminal" }` 不写任何后续状态；started 成功且有 lease 时启动续租 interval，返回 `"lost"` 停续租 + JSON 日志 `profile_build_lease_lost`，**try/finally 保证 handler 退出时 clearInterval**（interval 泄漏会让 vitest 挂住，测试自然兜底）。
- `queue-runtime.test.ts`：心跳首轮/stop 删行、terminal-skip（对 failed run 投任务返回 `run_already_terminal` 且无新 step/toolcall/provider 调用）、lease 续租/lost 用例，真实 Redis + Postgres 隔离。

### S6 — apps/web：queued 停留告警 + 失败码文案 + 503 渲染

- `profile-build-explainability.ts` 新增（**reporter 只读确认三个符号**）：`profileBuildQueuedOverdueThresholdMs = 60_000`（行 169）、`isProfileBuildRunQueuedOverdue(createdAt, nowMs, thresholdMs?)`（`Date.parse` 失败返回 false）、`selectRunFailureCode(resultSummary)`（窄化模式）。**时间基准裁决 `run.createdAt`**（server 时刻对比客户端 now，恢复轮询旧 run 时立即如实告警，而非轮询起点白等 60s）。
- `ProfileBuildPage.tsx` 的 `BuildRunOutcomeBanner`：queued 且 overdue → amber 配色 + `build.outcome.queuedOverdueTitle/Body`（2s 轮询 setState 已触发重渲染，无额外 timer）；failed 按 `selectRunFailureCode` 切 `failedWorkerUnavailableBody`/`failedLeaseExpiredBody`，其余维持通用 `failedBody`；503 action error → `t("build.errors.workerUnavailable")`。
- i18n en/zh 同步补齐五个新 key（**reporter 只读确认 en 侧五键**）：`build.outcome.queuedOverdueTitle`/`queuedOverdueBody`/`failedWorkerUnavailableBody`/`failedLeaseExpiredBody` + `build.errors.workerUnavailable`；不新增 JSX 字面量（棘轮已覆盖 profile 模块）。
- 纯函数用例 + `ProfileBuildPage.test.tsx` 渲染用例（旧 createdAt 字符串驱动，不 mock 时钟）。

### S7 — 端到端验证 + Postman + 文档收口

- Postman 版本集 `docs/core/testing/postman/version/202607101027-profile-build-lifecycle-guard.json`（从 root.json 复制增补，**未改 root.json**；变量泛型化，无密钥）。**reporter 只读确认文件存在**。
- `docs/core/architecture/modules/personaBuild.md` 增「run 生命周期监护（2026-07-10 起）」节（两条超时规则、lease、健康门、错误码、env 表、与单飞行的关系）。**reporter 只读确认该节存在**。
- 五个模块 README（api/worker/web/db/contracts）同步。
- E2E 三段式 Playwright 证据 + `evidence.json` 落 `e2e-evidence/`（见 §4）。

## 3. 全局验收门（已验证事实）

> reviewer 独立复核为 **pass**：四 gate 亲自重跑全绿；executor 亦各自跑过一遍。

- `pnpm typecheck` / `pnpm test` / `pnpm lint` / `git diff --check` 全绿。
- `pnpm test` 规模：**75 文件、691 项**（该规模数字为 executor 与 reviewer 复跑口径；reviewer 复核结论为全绿）。
- reviewer 十项设计落点逐条 pass，含头号项 **Q1 事务顺序**（先原子抢占 outbox 置 `failed_final` 再仅对抢占集置 run failed）。
- `rg` 扫本任务新增实现文件的 TODO/FIXME/stub/placeholder/mock/fake/dummy：仅测试内真外部边界（provider stub / 存量时间戳改写为数据准备）——由 S7 门槛覆盖。

## 4. E2E 证据（已验证事实：真实时序、未改阈值）

> reviewer 亲自重跑 503 健康门（确认 zh 文案渲染、零 run 创建）；本报告作者亲自查看 `phase-b-01` 截图确认 amber 告警渲染真实。全链路复现于 workspace `workspace_95af0659`（Genshin，17 targets + 3 context），测试用户 f36meng@gmail.com；provider `TEXT_*` 探测 HTTP 200（doubao-seed-2-1-pro）。以下引用相对本目录的 `e2e-evidence/`。

**Phase A — POST 健康门 503（[phase-a-01-503-worker-unavailable-en.png](e2e-evidence/phase-a-01-503-worker-unavailable-en.png)、[phase-a-02-...-zh.png](e2e-evidence/phase-a-02-503-worker-unavailable-zh.png)）**：worker `kill -9` 后心跳老化至 80s（>45s 新鲜窗）→ UI 点 Start → `POST /profile-builds` 返回 **503**，页面渲染 `build.errors.workerUnavailable` 本地化文案（en/zh 各一截图），`error.code=WORKER_UNAVAILABLE`，**runsCreated=0**（健康门在建 run 前拦截）。

**Phase B — queued 超时看门狗（run `c74ed001`，createdAt `2026-07-10T02:13:02Z`）**：worker 重启+确认新鲜心跳 → 单命令 curl `POST`（HTTP 201，run queued）后**立即** `kill -9` worker，使 outbox 停在 pending（attempt_count=0）。
- t=60s（[phase-b-01-queued-overdue-amber-en.png](e2e-evidence/phase-b-01-queued-overdue-amber-en.png)）：**amber 停留告警**「Build queued longer than expected」+ 完整 body，标题色 `rgb(252,211,77)=#fcd34d`。reporter 查看该截图确认无误（Start 按钮同时因 P0 单飞行禁用）。
- t=121s（[phase-b-02-failed-worker-unavailable-en.png](e2e-evidence/phase-b-02-failed-worker-unavailable-en.png)）：sweeper 置 run `failed`，`result_summary.failureCode='WORKER_UNAVAILABLE'`、outbox `failed_final`（last_error `terminated by profile build queued watchdog`）、prepare_build 成功 + 6 下游步骤 failed、**provider_traces=0**、UI 渲染 WORKER_UNAVAILABLE 专属 body（非 lease 变体）。

**Phase C — 恢复零补跑 + 单飞行解锁（[phase-c-01-...running.png](e2e-evidence/phase-c-01-new-run-running-en.png)）**：worker 恢复、观察 >1 个 sweeper+publisher 周期（~35s）→ 对 failed run `c74ed001` 的补跑防御断言**全部成立**：status/failureCode/updatedAt 不变、provider_traces 仍为 0、outbox 仍 `failed_final`、worker 日志零引用该 run。随后再 `POST` → **HTTP 201**（单飞行锁已释放，非 409），新 run `1766a15e` 进入 `running`、拿到 live worker 的 lease（TTL 随 30s 定时器保持高位）、步骤推进、1 provider_trace。
- 附带 lease 回收证据（[phase-c-02-lease-expired-failed-en.png](e2e-evidence/phase-c-02-lease-expired-failed-en.png)）：为收束 provider 成本并抵达干净终态，杀掉 `1766a15e` 的 worker 制造僵尸 running，由**真实 lease 机制**（非改阈值）在 kill 后 192s 回收为 `failed`、`failureCode='RUN_LEASE_EXPIRED'`，UI 渲染 lease 专属 body。这条既是 RUN_LEASE_EXPIRED 的实测证据，也验证了 terminal-skip：最终托管重启后一条被杀 phase-c run 的 stalled BullMQ job 被重投，`markProfileBuildStarted` terminal-skip 吸收，两条 E2E run 保持终态、零复活、无新 step/provider 调用。
- 收尾环境：三件套托管（api/web/worker 单父子对）、readiness 含 sweeper + heartbeat repo、心跳新鲜、非终态 run=0、pending outbox=0；保留证据 run 两条（`c74ed001` WORKER_UNAVAILABLE、`1766a15e` RUN_LEASE_EXPIRED）。

## 5. 错误码与 env 参数表（已验证事实）

**错误码（契约常量，`packages/contracts/src/profile-build.ts`）**

| 常量 | 值 | 语义 |
|---|---|---|
| `profileBuildWorkerUnavailableErrorCode` | `WORKER_UNAVAILABLE` | 双语义共码：POST 503 envelope 的 `error.code`；queued 超时(Q1/Q2)fail 的 `resultSummary.failureCode` |
| `profileBuildRunLeaseExpiredErrorCode` | `RUN_LEASE_EXPIRED` | running lease 回收（僵尸 running）的 `resultSummary.failureCode` |
| `PROFILE_BUILD_RUN_ALREADY_TERMINAL` | （repository error code，非契约常量） | 终态写守卫命中（finalize/savePersonaVersion 竞态）→ 事务回滚 |

**env + 代码默认（db 包 env-free，阈值由调用方传参）**

| 变量 | 进程 | 默认 | 语义 |
|---|---|---|---|
| `PROFILE_BUILD_QUEUED_TIMEOUT_MS` | api | 120000 | Q1/Q2 的 queued 超时 T_q |
| `PROFILE_BUILD_SWEEP_INTERVAL_MS` | api | 30000 | sweeper 周期（启动即跑首轮） |
| `WORKER_HEALTH_FRESHNESS_MS` | api | 45000 | 心跳新鲜窗 F（=3×心跳周期） |
| `WORKER_HEARTBEAT_INTERVAL_MS` | worker | 15000 | 心跳周期 |
| `WORKER_RUN_LEASE_RENEW_MS` | worker | 30000 | 续租周期 |
| `WORKER_RUN_LEASE_TTL_MS` | worker | 180000 | lease TTL（=6×续租周期，容忍 GC/CPU 饥饿不误杀） |

前端 queued 停留告警阈值为代码常量 `profileBuildQueuedOverdueThresholdMs = 60000`（前端无 env；后端 120s fail 是权威出口，60s 只是先行提示，两级刻意错开）。

## 6. 偏差裁决摘要（已验证事实：reviewer 逐条 accept）

reviewer 独立复核五条 executor 自报偏差，全部 **accept**：

1. **S4 fixture 集中种心跳**：既有 POST 用例统一在隔离 schema 种一行新鲜心跳（数据准备，worker 进程不在 API 测试边界内，非 mock）。
2. **S4 时间回拨 5min**：503/reconcile 用例用 `now()-5min` 改写存量 `last_seen_at`/`created_at` 驱动，操纵存量时间戳而非 mock 时钟。
3. **S5 两处断言词面从 `trace_already_finalized` 调整为 `run_already_terminal`**：对齐 handler 新增的 `skippedReason` 值。
4. **S7 phase-c 以 lease 回收收尾**：为收束 provider 成本（17 targets）用真实 lease 机制把 running run 收敛到干净终态，顺带产出 RUN_LEASE_EXPIRED 证据（未改阈值）。
5. **S7 phase-b 以原子时序 curl POST 后立即 kill worker**：单命令保证 201 后 outbox 停在 pending 的时序，复现 Q1 未投递超时路径。

reviewer 另对 DB/截图/浏览器抽查一致，并亲自重跑 503 门（zh 文案渲染、零 run 创建）。

## 7. 本报告作者的只读复核（reporter）

为使数字与路径经得起追问，reporter 执行以下**只读**核对（未运行测试、未改任何代码）：

- 迁移 `0014_profile_build_lifecycle_guard.sql` 存在，头注释与设计一致（lease 两列 + `worker_heartbeats` 表 + bootstrap 镜像惯例说明），DDL 正文在。
- 三个新文件确实存在：`packages/db/src/worker-heartbeat-repository.ts`、`apps/worker/src/worker-heartbeat.ts`、`apps/api/src/profile-build-run-sweeper.ts`。
- 契约两常量字面量在（`profile-build.ts:20/23`）；repository 新方法/错误码/守卫原语在（`expireStalledProfileBuildRuns`、`renewProfileBuildRunLease`、`alreadyTerminal`、`PROFILE_BUILD_RUN_ALREADY_TERMINAL` 入 union、`assertRunNotTerminal` 三处调用）。
- API wiring（sweeper 启动、heartbeat repository、三 env 解析、readiness 两项）在 `runtime-services.ts`；worker wiring（三 env、`startWorkerHeartbeat`、`skippedReason: run_already_terminal`、`profile_build_lease_lost` 日志）在 `dev-worker.ts`/`profile-build-handler.ts`。
- web 三符号 + en 侧五个 i18n key 在；Postman 版本集与 `personaBuild.md` 监护节存在。
- 亲自查看 `e2e-evidence/phase-b-01-queued-overdue-amber-en.png`，确认 amber 停留告警文案与配色渲染真实。

## 8. 已知边界与遗留（非阻塞）

- **chat-response / persona-embedding 队列未覆盖同类监护**（design §6.4）：同样存在 queued 吸收态（幅度更小），本任务的心跳表 + sweeper 模式可直接复用，**建议另立任务**。
- **`worker_heartbeats` 历史陈旧行不主动清理**：`test:restart` 中断路径（已知运维坑）可能留下陈旧心跳行，由 freshness 窗口（45s 后过期）天然自愈，无清理逻辑（design §6.6）。
- **误回收的残余窗口**（design §6.3）：worker 存活但 Postgres 不可达 >180s → lease 过期被回收，worker 恢复后终态写被守卫拒绝、事务回滚、run failed(RUN_LEASE_EXPIRED) 成最终事实、构建成果丢弃。可接受（Postgres 不可达 3 分钟本身已是更大事故）。
- **时序参数为经验值**（design §6.1）：120s/180s/45s 未经生产验证，已全部 env 化，坏了改配置不改代码。

## 9. 关键文件路径索引

- 迁移/schema：`packages/db/migrations/0014_profile_build_lifecycle_guard.sql`、`packages/db/migrations/0000_persona_memory_v10.sql`（bootstrap 镜像）、`packages/db/src/schema.ts`
- Repository：`packages/db/src/profile-build-repository.ts`（`expireStalledProfileBuildRuns`/`renewProfileBuildRunLease`/terminal-skip/终态守卫）、`packages/db/src/worker-heartbeat-repository.ts`
- 契约：`packages/contracts/src/profile-build.ts`
- API：`apps/api/src/profile-build-service.ts`（健康门 + 内联 reconcile）、`apps/api/src/profile-build-run-sweeper.ts`、`apps/api/src/runtime-services.ts`
- Worker：`apps/worker/src/worker-heartbeat.ts`、`apps/worker/src/dev-worker.ts`、`apps/worker/src/profile-build-handler.ts`
- 前端：`apps/web/src/profile/profile-build-explainability.ts`、`apps/web/src/profile/ProfileBuildPage.tsx`、`apps/web/src/i18n/locales/{en,zh}/profile.json`
- Postman：`docs/core/testing/postman/version/202607101027-profile-build-lifecycle-guard.json`
- 真值文档：`docs/core/architecture/modules/personaBuild.md`（run 生命周期监护节）
- E2E 证据：同目录 `e2e-evidence/`（6 png + evidence.json）

## 10. 后续动作

- **归类**：已按 docs-finalize 归入 `docs/feat/086-profile-build-run-lifecycle-guard/`（主文档=本报告），feat INDEX 已登记。
- **另立任务**：chat-response / persona-embedding 队列复用本机制的监护覆盖（design §6.4）。
- **真值文档**：`personaBuild.md` 已在本任务内补记监护节；若契约索引 `docs/core/contracts/` 需同步补记两错误码/心跳表指针，由主会话另行裁决派单。
