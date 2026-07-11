---
type: fix
scope: personaBuild
layers: [infra,worker,db,api,web,contracts]
status: completed
date: 2026-07-11
---

# 094（原 092）任务报告 — Profile Build 抽取成本与 Trace 可观测修复

Status: completed —— 已合并 main（56852246），/docs-finalize 让号 092→094
Date: 2026-07-11
分支: claude/model-reasoning-cost-fix-3eb7c9（worktree）

## 交付范围（六个问题，全部修复）

| # | 问题 | 修复 |
|---|---|---|
| P1 | 五域抽取串行/半并发（角色域先跑 4.7min，其余四域并发上限 2） | 五域同池全并发；`defaultSectionConcurrency` 2→5；失败聚合改为全部完成后统一抛出（core 失败仍失败全 run，non-core 保持 completed_partial 语义） |
| P2 | 并发/容量参数零 env 化 | `WORKER_QUEUE_CONCURRENCY`（BullMQ Worker 并发，默认 1）、`WORKER_MAX_QUEUED_JOBS`（outbox 背压上限，默认 0=不限）、`PROFILE_BUILD_SECTION_CONCURRENCY`（默认 5）进 .env.example/.env.local |
| P3 | 推理强度/thinking 全硬编码 | `PROFILE_EXTRACTION_REASONING_EFFORT` / `PROFILE_EXTRACTION_THINKING` / `PROFILE_MERGE_REASONING_EFFORT` / `PERSONA_CHAT_REPLY_REASONING_EFFORT` / `PERSONA_CHAT_RETRIEVAL_THINKING`，集中 loader（apps/worker/src/model-reasoning-config.ts）白名单校验非法抛错；代码默认=091/D4 行为；用户裁决 .env.local 中 merge 档设 **low** |
| P4 | Trace 展开详情无反应、Provider 调用信息不可见 | 三层接通：ark client 多 hook 组合 + model-call 落库 hook 接进 chat 两客户端（`PERSONA_PROVIDER_TRACE`，本地 full）；API 新增 model-calls 列表 + payload 两路由（requireWorkspaceAccess + scope 校验）+ Next 代理；三个 Trace 视图展开详情真实交互，Chat 页可见 prompt 原文/输出/token（含 reasoning）/耗时/时间，Profile Build 页展开 token 明细+耗时+脱敏元数据 |
| P5 | merge incomplete 截断失效（reference_goal S1） | `defaultMergeMaxOutputTokens` 8192→16384；`ProfileMergeProviderError` 结构化携带 providerStatus/truncated；截断类失败二次尝试 ×2（`truncationRetryMaxOutputTokens`）；非截断语义不变；replay「每 run target 最多真调一次」幂等保持 |
| P6 | run 终态提前翻转（reference_goal S2） | 终态从 `savePersonaVersion` 剥离（`finalizeRunStatus` 开关），target 循环后聚合翻转：任一 commit→completed、全 no-delta→completed_no_delta；终态→retention→write_trace 顺序、assertRunNotTerminal、崩溃重投递均有真实 Postgres 测试背书 |
| 审查追加 | 背压全局 FIFO 队首阻塞（饱和队列老行每轮占满 claim，健康队列饥饿） | `requeuePending(id, delayMs)`：跳过行 `next_attempt_at` 推后一个轮询间隔让出 claim 名额；饥饿回归测试 + 突变验证 |

## 验收证据

- 四门禁（主会话亲自重跑）：`pnpm typecheck` ✓、`pnpm lint` ✓、`pnpm test` 84 文件 / 775 通过 ✓、`git diff --check` ✓。
- env 生效：非默认值（effort=low）端到端进请求体有单测；非法值（ultra/-3）loader 抛错、worker 启动失败。
- 浏览器（Playwright，隔离端口 8790/3005）：展开详情可交互；Chat 页两条真实 ark 调用（retrieval 2368ms / final reply 27803ms、reasoning 511 tokens、prompt 原文与输出 JSON 可见）；Profile Build 页 token 明细（reasoning 10647）+ 282s 耗时可见。
- 安全：新 payload 路由（prompt 原文属敏感数据）经 route 层 requireWorkspaceAccess + service 层 workspace/session/message scope 双重校验（主会话亲自复核）。
- Postman：docs/core/testing/postman/version/202607110121-trace-model-calls.json。

## 验收过程事件

- reviewer 独立复核与六镜头对抗审查工作流在执行中撞上账户月度花费限额：reviewer 中断（已完成部分：env 文件核对通过）；对抗审查 6 镜头中 5 个完成发现、安全镜头未跑成、验证票大面积缺失。补偿措施：主会话亲自重跑四门禁、亲自核实唯一存活发现（背压饥饿，确认为真并已修复）、亲自补查安全镜头（通过）。
- 端到端 live 成本回归**未执行**：共享 Redis 队列被并行 worktree `chat-trace-debug-info-ce7b0c` 的 worker 抢占，无法可靠隔离。替代证据为上表单测/集成测试与浏览器验证。建议用户在合并后对 071023Test 重跑一次构建，观测：五域 Trace 时间戳同刻开始、`prompt.profile.merge.patch.v3` parsed 且 mergeStrategy:"llm"、run 终态翻转 ≈ 全部 target 完成时刻。

## 遗留项（合并/收尾时处理）

1. **编号让号**（已完成：092→094）：主检出 092 已被 `092-profile-build-merge-incomplete-budget` 占用，本 draft 目录合并回本地分支后由 /docs-finalize 以全局 max+1 重新领号并改名。
2. **model-call blob key 方案收敛**：并行 worktree 写入的 2 行旧 key（`…-{mcrefId}.json`）与本分支 `buildPersonaChatModelCallArtifactKey`（`…-{kind}.json`）不一致，旧行在本分支读路径返回 payload_missing；两分支合并时须统一。
3. Profile Build 侧展示的是 prompt 模板引用 + 脱敏元数据（沿用 provider_traces 审计设计），原始 prompt/输出全文仅 Chat 页可见；若需要 build 侧原文，另立任务扩展作用域。
4. 多 target 混合场景（commit+duplicate）重投递只能还原最后一条 save step 的 mergeResult——094 前既有特性，非本次引入，记录备查。
