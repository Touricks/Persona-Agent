# Profile Build「构建运行」点击后 5min 无反馈 — 端到端诊断报告

- Date: 2026-07-09
- Status: 诊断完成（未做代码修复，本报告为分析产出）
- 复现方式: Playwright 浏览器复现 + Postgres/Redis 运行时取证 + 代码勘查
- 环境: 本地 dev（api=8787 ✅ / web=3000 ✅ / **worker=缺失 ❌** / postgres+redis+qdrant+minio docker ✅）

## TL;DR

**直接根因是运维态问题：本次会话只手动启动了 api 和 web，dev-worker 进程从未启动。** Profile Build 的触发链是事务性 outbox 模式——API 同步写入 `profile_build_runs(status=queued)` + `queue_outbox(pending)` 后立即返回 201，**投递 BullMQ 和 `queued→running` 状态推进全部发生在 worker 进程内**。worker 不在，run 永远停在 `queued`，前端 2s 轮询工作正常但读到的状态永不变化 → 用户感知"5min 无变化"。

**幂等结论：后端对"重复点击"没有任何幂等控制。** 每次点击都创建一个全新 run（今天 12:23 / 12:30 两次点击各建一个 run；诊断复现又建第三个，POST 返回 201 而非 409）。现有幂等只覆盖"同一 run 的队列重复投递"（deterministic job_id），不覆盖"重复触发"。

**衍生风险（重要）**：当前 `queue_outbox` 里积压 3 条 pending。**worker 一旦重启，3 条会全部被 publisher 拉起投递，3 个完整构建会真实执行**（同一 workspace 同一 source，provider 成本 ×3）。重启 worker 前建议先清理（见 §6）。

---

## 1. 复现与证据（反馈回路）

反馈回路 = Playwright 驱动真实浏览器 + Postgres/Redis 直查。复现步骤：登录测试用户 → 进入 `workspace_95af0659` 的 `/profile/build` → 观察 → 点击 Start Profile Build → 抓网络请求与 DB 状态。

### 1.1 点击前页面状态（用户 12:30 点击留下的现场）

- 页面自动恢复轮询最新 queued run `profile_build_run_9099c3a4`（挂载时经 `getTraceConsoleOverview` + `selectResumableProfileBuildRunId` 恢复，[ProfileBuildPage.tsx:112-127](../../../apps/web/src/profile/ProfileBuildPage.tsx)）；
- Build run 卡片显示静态文案 **"Build queued — The workflow has been accepted and is waiting for worker execution."**；
- Mission Control Timeline 仅 "Prepare build — succeeded"（12:30:03），其余 step 全部 not started；五域卡片全部 0/0/0 not started；
- **已存在 queued run 时，Start Profile Build 按钮仍可点击（未禁用）**。

截图：[profile-build-stuck-queued.png](profile-build-stuck-queued.png)

### 1.2 复现点击（12:41:42 UTC）

网络序列（Playwright 抓取）：

```
[GET]  /api/workspaces/.../trace/profile-build/profile_build_run_9099c3a4... => 200  ← 每 2s 一次，共 20+ 次，状态恒为 queued
[POST] /api/workspaces/.../profile-builds                                   => 201 Created  ← 复现点击
[GET]  /api/workspaces/.../trace/profile-build/profile_build_run_6e921806... => 200  ← 轮询切到新 run，同样恒为 queued
```

要点：
- POST 返回 **201 + 全新 runId**（`6e921806`），没有 409/去重——幂等缺失的运行时实证；
- 点击后 UI 唯一变化是 run metadata 里的 runId/updated 时间戳换成新 run，状态 chip 仍是 `queued`，视觉上与点击前几乎无差别；
- **旧 queued run（9099c3a4）被静默放弃轮询**，成为 UI 上不可见的孤儿 run。

### 1.3 数据库/队列取证

```
-- profile_build_runs（复现后）
6c33d7fe  queued  2026-07-09 12:23:08 UTC  ← 用户第一次点击
9099c3a4  queued  2026-07-09 12:30:03 UTC  ← 用户第二次点击（约 7min 后，前端无反馈导致重试）
6e921806  queued  2026-07-09 12:41:42 UTC  ← 本次诊断复现点击

-- queue_outbox: 3 条 pending，attempt_count=0，next_attempt_at=NULL（从未被拉取）
-- Redis: keys 'bull:*' 为空，profile-build 队列深度 0（BullMQ 从未收到任何任务）
```

### 1.4 进程取证

`ps` 显示本次会话（19:38 本地时间启动）只有：`pnpm dev:web`（next dev, :3000）和 `pnpm --filter @persona-memory/api dev`（tsx src/server.ts, :8787）。**无任何 dev-worker 进程**。托管启动序列本应是 worker/web/api 三件套（[local-dev.ts:253,693](../../../packages/local-dev/src/local-dev.ts)）。这与已知运维坑一致：手动分别起服务/`test:restart` 中断后容易漏 worker。

---

## 2. 问题 1：前端为何"没有任何用户提示、5min 无变化"

严格说前端**有**反馈，但反馈的信息量不足以让用户区分"正常排队"和"永远不会执行"：

1. **点击瞬间**：按钮短暂进入 `isStarting` 禁用态（POST 往返 <1s 即恢复），无 toast/snackbar 确认（[ProfileBuildPage.tsx:170-192](../../../apps/web/src/profile/ProfileBuildPage.tsx)）。
2. **点击之后**：Build run 卡片渲染 "Build queued / waiting for worker execution" 静态文案（`BuildRunOutcomeBanner`，queued 分支），run metadata 显示 `status: queued` chip。**没有 spinner、没有排队时长、没有进度预期、没有"等待超时"告警。**
3. **轮询本身工作正常**：每 2s 一次 `GET /trace/profile-build/{runId}`，全部 200（`shouldPollProfileBuildRun` 对 queued/running 持续轮询，[profile-build-explainability.ts:118-120](../../../apps/web/src/profile/profile-build-explainability.ts)）。问题不在轮询，而在**被轮询的状态永不变化**。
4. **感知放大因素**：若用户点击前页面已在展示上一个 queued run（恢复轮询机制），再次点击后页面结构完全不变、只有 runId/时间戳 chip 变化——肉眼上等于"点了没反应"。

结论：前端"无变化"是**忠实地渲染了一个永不推进的后端状态**，且缺少三类 UX 信号：点击成功确认（toast）、queued 停留时长/超时提示、worker/队列健康度提示。

## 3. 问题 2：后端是否有幂等控制

**对"重复触发构建"：没有。**

| 层 | 现状 | 证据 |
|---|---|---|
| 前端按钮 | 仅 in-flight 期间禁用（`isStarting`），返回即解除；**存在 queued/running run 时不阻止再次点击** | [ProfileBuildPage.tsx:681](../../../apps/web/src/profile/ProfileBuildPage.tsx)；复现截图中按钮可点 |
| API route/service | 无 in-flight run 检查，直接透传 repository | [routes/profile-builds.ts:32-53](../../../apps/api/src/routes/profile-builds.ts)、[profile-build-service.ts:23-42](../../../apps/api/src/profile-build-service.ts) |
| Repository | `validateProfileBuildReadiness` 只校验就绪性（source ready/binding/role class），**不查已有 queued/running run**；runId = `randomUUID()` 每次全新 | [profile-build-repository.ts:1438-1483](../../../packages/db/src/profile-build-repository.ts) |
| DB 约束 | `profile_build_runs` 仅 PK + `(workspace_id, created_at)` 普通索引，**无 workspace 维度部分唯一约束**（如 `UNIQUE (workspace_id) WHERE status IN ('queued','running')`） | `\d profile_build_runs` 实查；[schema.ts:195-213](../../../packages/db/src/schema.ts) |
| 请求层 | 无 Idempotency-Key 机制 | 契约与 route 均无 |

**已有的幂等只在"run 内"生效**（防同一 run 重复投递/重复消费，不防重复触发）：
- `queue_outbox.job_id` 唯一约束 + `deterministicProfileBuildJobId(run.id)`（sha256）——但 run.id 每次点击都是新的，跨点击不去重（[profile-build-repository.ts:3315-3338](../../../packages/db/src/profile-build-repository.ts)、`queue_outbox_job_id_key` 实查）;
- `markRunRunning` 带 `CASE WHEN status='queued'` 乐观守卫，防同一 run 被重复启动（[profile-build-repository.ts:1541-1563](../../../packages/db/src/profile-build-repository.ts)）。

运行时实证：三次点击 → 三个 run 三条 outbox，POST 均 201。

## 4. 问题 3：从前端视角状态机 5min idle 的根因链

```
点击 → POST 201（API 事务：run=queued + 7 skeleton steps + outbox=pending）─┐
                                                                        │ 责任移交给 worker 进程
worker 进程不存在 ──→ outbox publisher（worker 内，5s 轮询）不运行 ──→ BullMQ 永远收不到任务
                                                                        │
                    queued→running 的唯一写入方（worker 的 markProfileBuildStarted）不存在
                                                                        │
前端 2s 轮询 trace read model（无缓存，force-dynamic）──→ 永远读到 status=queued ──→ UI 静态
```

四个叠加因素：

1. **进程缺失（直接原因）**：本次只起了 api+web，worker（含 outbox publisher + BullMQ consumer）没起。
2. **架构上 API 与执行完全解耦（设计使然，但缺监护）**：事务性 outbox 是正确模式，但**系统没有任何一处对"outbox pending 超时未投递 / run queued 超时未启动"报警或收敛**——`markProfileBuildRunFailed` 仅由 BullMQ 重试耗尽回调触发，没投递就永远不会 fail（[profile-build-repository.ts:1384-1423](../../../packages/db/src/profile-build-repository.ts)）。queued 是个**无出口的吸收态**（除非 worker 出现）。
3. **前端无异常暗示**：轮询对 queued 无限等待，无"排队超过 N 秒仍未开始"的提示阈值。
4. **API 不自知**：`POST /profile-builds` 返回 201 前不检查 worker/队列健康度（连 Redis 心跳都不看），"接受了一个永远不会被执行的任务"。

**旁证（同一状态机漏洞的另一表现）**：DB 中还有 6 个 7 月 1 日的 run 卡在 `running`（worker 中途被杀）。running 同样没有 lease/心跳/超时回收，前端对这类 run 也会无限轮询。idle 不止发生在 queued。

## 5. 各链路环节判定汇总

| 环节 | 状态 | 判定 |
|---|---|---|
| 前端点击 → POST | ✅ 正常 | 请求正确发出，body 组装正确 |
| Next proxy → Fastify | ✅ 正常 | 201，事务落库成功 |
| DB 写入（run/steps/outbox） | ✅ 正常 | 三表数据完整一致 |
| outbox → BullMQ 投递 | ❌ 未发生 | publisher 在 worker 内，worker 缺失 |
| BullMQ → 执行/状态推进 | ❌ 未发生 | 同上 |
| 前端轮询 read model | ✅ 正常 | 2s 间隔、全 200、无缓存干扰（workspace-shell-cache 与此无关） |
| 触发幂等 | ❌ 缺失 | 三次点击三个 run |
| 异常可观测性 | ❌ 缺失 | 无 queued 超时、无 worker 健康检查、无前端超时提示 |

## 6. 修复建议（按层分级，未实施）

**运维即时（本次解堵）**
- 重启 worker 前先处理积压，避免 3 个重复构建全量真跑：保留最新 run（或按需保留一个），其余置 `cancelled` 并将对应 outbox 置 `failed_final`（或直接删 outbox 行）。参考 SQL：
  ```sql
  -- 保留 6e921806，取消另外两个（按需调整保留对象）
  UPDATE profile_build_runs SET status='cancelled', updated_at=now()
   WHERE id IN ('profile_build_run_6c33d7fe-216c-475c-83ba-8fd47b347aae',
                'profile_build_run_9099c3a4-8ee1-471d-abd5-d7668e70041b');
  UPDATE queue_outbox SET status='failed_final', updated_at=now()
   WHERE payload->>'profileBuildRunId' IN ('profile_build_run_6c33d7fe-216c-475c-83ba-8fd47b347aae',
                                           'profile_build_run_9099c3a4-8ee1-471d-abd5-d7668e70041b');
  ```
- 用托管序列启动（`pnpm local:dev:start` / `test:restart`，含 worker），启动后 `pgrep -fl dev-worker` 确认**单** worker 父子对；
- 顺带清理 6 个 07-01 的僵尸 running run。

**后端幂等（P0 建议）**
- 触发幂等：`startProfileBuild` 事务内先查同 workspace 是否已有 `queued/running` run，有则返回 409（typed error envelope）或直接返回既有 run（软幂等）。加部分唯一索引兜底：`CREATE UNIQUE INDEX ... ON profile_build_runs (workspace_id) WHERE status IN ('queued','running')`，与应用层检查双保险。

**状态机监护（P1 建议）**
- queued 超时：outbox pending 超过阈值（如 2min）未 sent → run 置 failed（错误码类似 `WORKER_UNAVAILABLE`），可由 API 侧惰性检查（读 trace 时判定）或独立 sweeper 实现；
- running lease：worker 心跳/lease 超时回收，消灭僵尸 running；
- `POST /profile-builds` 前置 worker/队列健康检查（Redis ping + 最近 outbox 投递延迟），不健康直接 503 typed error，而不是接受一个不会执行的任务。

**前端 UX（P1 建议）**
- 点击成功后给显式确认（toast/snackbar，走 `t()` 补 en/zh）；
- queued 停留超过阈值（如 60s）时把静态 "Build queued" 升级为警示态："排队时间超出预期，构建服务可能未运行，请检查 worker"；
- 存在 queued/running run 时禁用 Start 按钮（与后端幂等配套），避免用户以重复点击作为"重试"。

## 7. 本次诊断的副作用与清理

- 复现点击新建了 run `6e921806`（queued）+ 1 条 pending outbox，已计入 §6 清理建议范围；
- 未修改任何代码，未添加任何插桩；Playwright 会话产物在 `.playwright-mcp/`（可删）。

### 7.1 清理执行记录（2026-07-09，用户授权）

§6 的"运维即时"清理已执行（单事务）：9 个滞留 run（3 queued + 6 僵尸 running）全部置 `cancelled`；3 条 pending outbox 置 `failed_final`（`last_error_redacted` 注明人工终结原因）。执行后 `profile_build_runs` 无 queued/running，`queue_outbox` 无 pending，Redis 队列为空——worker 重启不会触发任何补跑。浏览器复核：Profile Build 页回到 "No profile build started yet"，轮询停止（恢复轮询逻辑只认 queued/running）。

顺带观察：run 被置 cancelled 后在 Build 页完全不可见（页面只自动恢复 queued/running run），历史仅能从 Trace Console 查看——cancelled 态的可见性是否符合产品预期，可在后续 UX 修复时一并裁决。

### 7.2 追问解答：为什么"启动了 docker 全部容器"仍没有 worker

[docker-compose.yml](../../../docker-compose.yml) 里**只有 4 个基础设施服务**：postgres、redis、minio、qdrant（compose project 名 `persona-memory`）。**api、web、worker 三个应用进程不在 compose 内**，它们是宿主机上的 pnpm/tsx 进程（dev 热重载形态），由托管命令 `pnpm local:dev:start` / `local:test:restart` 按 worker→web→api 顺序拉起（[local-dev.ts:253,693](../../../packages/local-dev/src/local-dev.ts)）。

因此 Docker Desktop 里 4/4 容器全绿只代表"存储/队列底座就绪"，不代表任何业务进程在跑。本次事故即：容器全绿 + 手动起了 api/web + 漏起 worker → 队列有底座但无生产者（outbox publisher）也无消费者。运维口径应以 `pgrep -fl dev-worker`（或 local-dev 托管序列的 readiness 输出 `worker_redis=... queues=...`）为准，而非容器面板。

## 8. 关键代码锚点索引

- 按钮/启动/轮询：[apps/web/src/profile/ProfileBuildPage.tsx](../../../apps/web/src/profile/ProfileBuildPage.tsx)（按钮 680-688；handleStartBuild 170-192；轮询 129-167；恢复轮询 112-127）
- 客户端：[apps/web/src/profile/profile-build-client.ts](../../../apps/web/src/profile/profile-build-client.ts)（start 98-118；detail 121-141）
- 轮询判定：[apps/web/src/profile/profile-build-explainability.ts:118-135](../../../apps/web/src/profile/profile-build-explainability.ts)
- API route/service：[apps/api/src/routes/profile-builds.ts:32-53](../../../apps/api/src/routes/profile-builds.ts)、[apps/api/src/profile-build-service.ts:23-42](../../../apps/api/src/profile-build-service.ts)
- Repository（事务/幂等/状态流转）：[packages/db/src/profile-build-repository.ts](../../../packages/db/src/profile-build-repository.ts)（startProfileBuild 532-549；readiness 校验 1438-1445；markRunRunning 1541-1563；markFailed 1384-1423；deterministic job id 3315-3338）
- Schema：[packages/db/src/schema.ts](../../../packages/db/src/schema.ts)（runs 索引 213；outbox 唯一 job_id 551）
- Worker：[apps/worker/src/dev-worker.ts](../../../apps/worker/src/dev-worker.ts)、[apps/worker/src/profile-build-handler.ts](../../../apps/worker/src/profile-build-handler.ts)、[apps/worker/src/outbox-publisher.ts](../../../apps/worker/src/outbox-publisher.ts)
- 托管启动序列：[packages/local-dev/src/local-dev.ts:253,693](../../../packages/local-dev/src/local-dev.ts)
