# 094（原 092）— Profile Build 抽取成本与 Trace 可观测修复

Status: completed（归档于 docs/fix/094-profile-build-cost-trace）
Created: 2026-07-10
Origin: 091（Chat 启动 Roleplay 照搬矫正）把外部调用的 reasoning effort 统一提到 medium、抽取工具环 thinking 打开后，未评估时间成本。端到端测试（工作区 071023Test）五域画像抽取墙钟 ~11 分钟（23:19:31–23:30:48），不可接受。

## 问题与现状事实（探查结论，全部带代码证据）

### P1 五域抽取未全并发
- 五域：`role_profile / dialogue_style / decision_action / relationship_memory / topic_memory`（packages/contracts/src/core.ts:27-33）。
- `role_profile` 被硬编码单独串行先跑（apps/worker/src/profile-section-extraction-service.ts:165），目的是 fail-fast + 共享 cache 前缀预热（:5-8, :163-164），**不是数据依赖**——其余四域输入只用 prepare 阶段的 `messages/targetRoles/speakerBindings`（:799-819, :822-824），不消费角色域产出。
- 其余四域走 `runWithConcurrency` 有界池（:173-175, 实现 :978-996），默认并发 **2**（`defaultSectionConcurrency`，:65；env `PROFILE_BUILD_SECTION_CONCURRENCY`，加载器 :224-235）。
- 观测时序（角色 4.7min → 风格+决策并行 → 关系等风格结束才起）与上述完全吻合。

### P2 并发/容量参数无 env 化
- 任务框架是 BullMQ（apps/worker/package.json:17）；每队列一个 Worker，`WorkerOptions` 未传 `concurrency`（apps/worker/src/worker-runtime.ts:69-72）→ 隐式 1。
- 队列无排队上限、无背压（bullmq-task-client.ts:114-117 只设 connection/prefix；深度只读观测 :74-84）。
- 用户所述「基础 thread / 临时 thread / 最大排队 job」在代码中无 piscina 式对应物，需按下方映射落地。

### P3 推理强度 / thinking 全部硬编码
- 分治结构：`generateStructuredJson` 只发 `reasoning.effort`（packages/ai/src/client/ark-responses-client.ts:100）；`generateWithTools` 只发 `thinking`（:133，`thinkingDisabled===false` 才开启）。
- 当前值（091/D4 裁决）：抽取五节 effort=medium（packages/ai/src/configs/profile-extraction-agent.v1.ts:25-29；兜底 apps/worker/src/profile-extraction-provider.ts:70）；抽取工具环 thinking=enabled（apps/worker/src/dev-worker.ts:85）；merge effort=medium（apps/worker/src/profile-merge-provider.ts:62）；Chat 成稿 effort=medium（apps/worker/src/persona-chat-reply-provider.ts:98）；Chat 检索环 thinking=disabled（dev-worker.ts:82）；会话摘要 effort=low（packages/ai/src/client/chat-session-summarize-provider.ts:79，D4 明确保留，本次不动）。
- 零 env 化；env 加载范式为自研 dotenv-lite（apps/worker/src/env.ts:11）+ 每变量 loader 函数（如 profile-section-extraction-service.ts:224）。

### P4 Trace 展开详情失效、Provider 调用信息缺失（三层叠加）
- 落库层（根因）：ark 客户端每次调用已产出 `durationMs/responseBody(usage)/httpStatus`（ark-responses-client.ts:270-284）；含 token/latency/prompt blob 的落库 hook `createProviderModelCallTraceHook`（apps/worker/src/provider-model-call-trace-hook.ts）**从未接线**——chat provider 只挂了本地 JSONL hook（persona-chat-reply-provider.ts:74），且客户端只支持单个 `onCall`（ark-responses-client.ts:69-79）；`PERSONA_PROVIDER_TRACE` 默认 off（provider-model-call-trace-hook.ts:33-45）。
- API 层：`personaChatModelCallRefSchema` 契约已有（packages/contracts/src/trace-console.ts:174-208，含 latencyMs/tokenUsage/artifactUri/payload endpoint），但 `listModelCallRefs/getModelCallRef`（packages/db/src/persona-chat-model-call-repository.ts:139,152）无任何 route 调用者；chat detail 响应不含 model calls（trace-console.ts:157-164）。
- 前端层：「展开详情 →」是无 onClick 的 `<Typography span>`（apps/web/src/trace/TraceConsoleWorkspaceView.tsx:346-348，i18n key `workspaceView.timeline.expandDetails`）；外层卡片 onClick 只切右侧面板且 detailRows 无 prompt/token/耗时（:585-660）；卡片是 `<button>` 内又嵌 `<Button LinkComponent>`（:330 vs :349-362，HTML 嵌套隐患）；会话详情页（TraceConsoleChatDetailView.tsx:336-376）无任何展开控件、只渲染脱敏 summary。

## 需求（用户裁决）

1. 五个画像域抽取**全并发**。
2. 线程池容量参数 `.env.local` 可配置：基础 thread 数、临时 thread 数、最大可排队 job 数。
3. 模型思考参数 `.env.local` 可配置：检索+合并、Chat 两侧的推理强度 + thinking。
4. Trace「展开详情」可用；Provider/工具调用节点可见输入提示词、输出、耗时、token 用量、会话时间（源自 ark response）。

## 方案要点与映射裁决

- **R1 全并发**：`role_profile` 并入同一 `runWithConcurrency` 池，取消先行串行门；失败聚合改为全部完成后统一 `throwForSectionFailures`（保留失败语义，放弃 fail-fast 提前省钱与 cache 前缀预热——用户以墙钟时间优先，记录该取舍）。段并发默认值提为 5（覆盖五域）。
- **R2 容量映射**（用户概念 → 实现）：
  - 基础 thread 数 → `WORKER_QUEUE_CONCURRENCY`：BullMQ Worker `concurrency`（四队列统一），默认 1（保持现行为）。
  - 临时 thread 数 → `PROFILE_BUILD_SECTION_CONCURRENCY`：job 内弹性抽取池上限，默认 5。
  - 最大可排队 job 数 → `WORKER_MAX_QUEUED_JOBS`：outbox 发布器投递前检查队列深度（waiting+delayed），达到上限则本轮跳过、下轮重试（背压不丢 job），默认 0=不限（保持现行为）。
- **R3 推理参数 env**（loader 白名单校验，非法抛错；默认值=当前 D4 行为，不静默变更）：
  - `PROFILE_EXTRACTION_REASONING_EFFORT`（minimal|low|medium|high，默认 medium）
  - `PROFILE_EXTRACTION_THINKING`（enabled|disabled，默认 enabled）
  - `PROFILE_MERGE_REASONING_EFFORT`（默认 medium）
  - `PERSONA_CHAT_REPLY_REASONING_EFFORT`（默认 medium）
  - `PERSONA_CHAT_RETRIEVAL_THINKING`（enabled|disabled，默认 disabled）
  - 全部同步写入 `.env.example` 与 `.env.local`；会话摘要 low 保持不动（D4 遗留边界）。
  - 用户裁决（2026-07-11）：`.env.local` 中 `PROFILE_MERGE_REASONING_EFFORT` 设 **low**（降耗时；代码默认仍 medium 不变）。截断护栏（R5 的 16384+自适应重试）保留——low 档在大输入上仍会产生数千 reasoning tokens，且 Ark Responses API 无独立思考/回复预算可指定（本仓 docs/reference/responseAPI_example/POST.md:159-170 schema：thinking 仅 type，reasoning 仅 effort，max_output_tokens 单池；usage 仅事后报 reasoning_tokens 明细）。Chat Completions API 的 `thinking.budget_tokens` 不适用（另一 API 面，且非回复预算保底）。
- **R4 Trace 三层接通**：
  - Worker：ark 客户端支持组合多个 `onCall`（或提供 compose helper）；把 `createProviderModelCallTraceHook` 接进 chat/抽取/merge 各 provider 客户端；`PERSONA_PROVIDER_TRACE` 写入 env 文件（本地默认 full 以满足排查需求）。
  - API：新增 model-call 列表/payload 读取 route（契约已备），chat detail 聚合返回或独立 endpoint。
  - Web：workspace 总览「展开详情」变为真实交互（修复 button 嵌套）；会话/Build 详情页 Provider/工具调用节点可展开，展示输入提示词、输出、latencyMs、tokenUsage、调用时间；新文案走 t() 双语。

### P5 merge incomplete 截断失效（reference_goal S1，2026-07-11 并入）
- 091 提交把 merge effort minimal→medium，但 `defaultMergeMaxOutputTokens = 8192` 未随抽取侧同步提 16384（apps/worker/src/profile-merge-provider.ts:10）。medium 档 reasoning tokens（6.2k–10.6k，计入 max_output_tokens）烧满上限，JSON 未输出即截断，provider 返回 status=incomplete；第二次尝试为字节相同重放（profile-merge-service.ts:343 起），确定性同败 → 双 target 4 连败全部 deterministic_fallback，LLM merge 静默失效（实测 run `profile_build_run_9ab1cd40-...`，~16 分钟纯浪费）。
- 现状核对（2026-07-11）：ark client 错误已携带 `providerStatus`（ark-responses-client.ts:60,236）；但 `ProfileMergeProviderError` 只透传 message（profile-merge-provider.ts:93），截断标记丢失；merge service 无截断感知、无按尝试预算提升。

### P6 run 终态提前翻转（reference_goal S2，2026-07-11 并入）
- `savePersonaVersion` 在每 target 循环内写 run 终态 completed/completed_no_delta（packages/db/src/profile-build-repository.ts:1387,1416）；target① 保存后 run 即显示完成，target② 在"已完成"表象下继续跑（观测失真；worker 中途崩溃则 target② 静默丢失）。

### 编号冲突备忘
主检出已存在 `docs/draft/092-profile-build-merge-incomplete-budget/`（同日立项，092 已被占）。本工作区 finalize 时按 draft 规则以本地状态重新领号（全局 max+1）并由 /docs-finalize 执行改名。

## 方案补充（R5/R6）

- **R5 merge 截断止损**：`defaultMergeMaxOutputTokens` 8192→16384；`ProfileMergeProviderError` 携带机器可判别 providerStatus/truncated（复用 ark client details，禁止下游字符串匹配）；merge service 截断类失败第二次尝试 `maxOutputTokens` ×2（命名常量、经既有 `ProfileMergeProviderRequest.maxOutputTokens` 传入），非截断错误保持现有重试语义，两败仍落 deterministic fallback（fallbackReason 格式不变），不破坏 `replayPersistedMergeDecisions`（:326-329）"每 run target 最多真调一次模型"的重投递幂等。
- **R6 终态聚合**：终态写入从 `savePersonaVersion`/duplicate-hash 剥离（或 finalize 开关），`runProfileMergeAndVersion` target 循环后一次性聚合写：任一真实 commit → completed；全部 no-delta → completed_no_delta；failed/completed_partial 语义不动；保持 终态→retention（`assertRunCompletedForRetention`）→write_trace 顺序；`assertRunNotTerminal` 与崩溃重投递（existingSaveStep 幂等恢复）仍成立。

## 验收标准

1. 端到端 Profile Build：五域抽取**同时开始**（Trace 时间戳佐证），总墙钟显著低于 11 分钟基线（约等于最慢单域）。
1a. 双 target 端到端：`prompt.profile.merge.patch.v3` 的 provider_traces 为 `parsed`、result_summary `mergeStrategy: "llm"`（不再 deterministic_fallback）；首个 target 保存后 run 仍 running，终态翻转时刻 ≈ worker_runs.finished_at。
2. 六个新 env 变量 + `WORKER_QUEUE_CONCURRENCY`/`WORKER_MAX_QUEUED_JOBS` 在 `.env.local` 改值后行为随之变化（至少验证一个 effort 降档与并发调整生效）；非法值启动即报错。
3. Trace UI：浏览器验证「展开详情」点击有反应；Provider 调用节点可见 prompt 输入/输出、耗时、token、时间。
4. pnpm typecheck / test / lint 全绿；相关模块 README 更新；API 变更补 Postman 版本化集合。
