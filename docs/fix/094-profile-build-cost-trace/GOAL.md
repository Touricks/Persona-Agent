# GOAL — 094（原 092）Profile Build 成本与 Trace 可观测修复

自包含执行计划。工作目录：本仓库检出根（以 `git rev-parse --show-toplevel` 为准）。背景与证据见同目录 PRD.md。编排纪律：代码实现逐切片派 executor；reviewer 独立复核；主会话裁决。

## 切片 1（executor）：抽取全并发 + 容量/推理参数 env 化（worker + packages/ai）

范围：apps/worker、packages/ai、.env.example、.env.local、相关模块 README、单测。

1. **五域全并发**（apps/worker/src/profile-section-extraction-service.ts）
   - 移除 :165 的 role_profile 先行串行门与 :171 的排除过滤，五域全部进入 `runWithConcurrency` 同一池。
   - 失败语义：全部 section 结束后统一 `throwForSectionFailures`（不再因 role_profile 失败提前中止其他域）。
   - `defaultSectionConcurrency` 2 → 5；`normalizeSectionConcurrency` 回落值同步。
   - 更新受影响单测与文件头注释（原 fail-fast/cache 预热说明作废）。
2. **容量参数 env 化**
   - `WORKER_QUEUE_CONCURRENCY`（正整数，默认 1）：apps/worker/src/worker-runtime.ts:69-72 的 `WorkerOptions` 传入 `concurrency`；dev-worker.ts 加载并注入四个队列 Worker。
   - `WORKER_MAX_QUEUED_JOBS`（非负整数，默认 0=不限）：outbox 发布器投递前查队列深度（waiting+delayed，参照 bullmq-task-client.ts:74-84 的 getJobCounts），达到上限本轮跳过该队列、下轮重试；不丢 job、不拒绝写 outbox。
   - `PROFILE_BUILD_SECTION_CONCURRENCY` 保持既有 loader（profile-section-extraction-service.ts:224-235），默认改 5。
   - loader 写法参照 dev-worker.ts:251-263 `loadPositiveIntEnv`（非法抛错）。
3. **推理参数 env 化**（默认值=当前行为，见 PRD R3 表）
   - 新建集中 loader（建议 apps/worker/src/model-reasoning-config.ts 或 packages/ai/src/client/config.ts 内）：`PROFILE_EXTRACTION_REASONING_EFFORT` / `PROFILE_EXTRACTION_THINKING` / `PROFILE_MERGE_REASONING_EFFORT` / `PERSONA_CHAT_REPLY_REASONING_EFFORT` / `PERSONA_CHAT_RETRIEVAL_THINKING`；effort 白名单 `minimal|low|medium|high`（packages/ai/src/types.ts:24），thinking 白名单 `enabled|disabled`，非法抛错。
   - 替换硬编码点：profile-extraction-agent.v1.ts:25-29 五节 effort（改为上层注入或配置工厂）、profile-extraction-provider.ts:70 兜底、profile-merge-provider.ts:62、persona-chat-reply-provider.ts:98、dev-worker.ts:82（检索环 thinking）、dev-worker.ts:85（抽取环 thinking）。
   - 会话摘要 chat-session-summarize-provider.ts:79 的 low **不动**。
   - 相关断言基线测试（ark-responses-client.test.ts、model.test.ts、persona-chat-model-call-repository.test.ts）按 env 化参数化。
4. **env 文件与文档**：新变量全部写入 `.env.example` 与 `.env.local`（带注释与默认值）；更新 apps/worker、packages/ai 模块 README。

验收：pnpm typecheck/test/lint 全绿；`PROFILE_EXTRACTION_REASONING_EFFORT=low pnpm test` 等非法/合法值行为可证；git diff --check 干净。

## 切片 3（executor，依赖切片 1 完成后串行；与切片 2 无文件交集可先行）：merge 截断止损 + run 终态聚合（reference_goal S1–S3）

范围：apps/worker/src/profile-merge-provider.ts、profile-merge-service.ts、packages/db/src/profile-build-repository.ts、packages/ai（仅当 client 需补 truncated 标记时）、相关单测与模块 README。设计细节见同目录 reference_goal.md 与 PRD.md R5/R6；现状核对（2026-07-11）：ark client 已有 providerStatus（ark-responses-client.ts:60,236），重点在 ProfileMergeProviderError 透传（profile-merge-provider.ts:93）与 service 截断感知重试、终态聚合。

1. **S1 预算+止损**：`defaultMergeMaxOutputTokens` 8192→16384；ProfileMergeProviderError 携带 providerStatus/truncated；截断类失败第二次尝试 maxOutputTokens ×2（命名常量，经 ProfileMergeProviderRequest.maxOutputTokens 按尝试传入）；非截断保持现有重试；两败落 deterministic fallback（fallbackReason 格式不变）；不破坏 replayPersistedMergeDecisions 幂等。
2. **S2 终态聚合**：见 PRD R6。
3. **S3 单测**：截断标记透传、二次尝试非同参、双 target 首 save 后仍 running、聚合终态规则、重投递幂等；只 mock 外部 provider fetch 边界。

## 切片 2（executor，依赖切片 1 合入后串行执行）：Trace 三层接通（contracts/db/api/web/worker）

范围：packages/contracts、packages/db、apps/api、apps/web、apps/worker、Postman 版本化集合、i18n 双语文案。

1. **Worker 落库层**
   - packages/ai/src/client/ark-responses-client.ts：`onCall` 支持组合多 hook（数组或 compose helper，保持向后兼容）。
   - 把 `createProviderModelCallTraceHook`（apps/worker/src/provider-model-call-trace-hook.ts）接进 chat 成稿、抽取、merge、工具环各 ark 客户端实例（与既有本地 JSONL hook 共存）。
   - `PERSONA_PROVIDER_TRACE` 写入 .env.example/.env.local（本地设 full）。
2. **API 层**
   - 新增 route：按 chat 会话/消息列 model-call refs + 按 ref 取 payload（prompt/response blob），契约用现成 personaChatModelCallRefSchema / payload endpoint schema（packages/contracts/src/trace-console.ts:174-208）；repository 用现成 listModelCallRefs/getModelCallRef。
   - chat detail 响应聚合 modelCalls（或独立 endpoint，二选一，取实现最小者但须前端可用）。
3. **Web 层**
   - TraceConsoleWorkspaceView：修复 `<button>` 内嵌交互元素；「展开详情」成为真实交互（点击展开该事件完整 detail）。
   - 会话详情页（TraceConsoleChatDetailView）与 Profile Build 详情页：Provider/工具调用节点可展开，显示输入提示词、输出、latencyMs、tokenUsage（prompt/completion/total）、调用时间戳；payload 惰性加载。
   - 新增文案全部走 t() 且 en/zh 同步补齐。
4. **Postman**：复制 root.json 到 version/{YYYYMMDDHHmm}-trace-model-calls.json，补新 route 冒烟（成功 + 典型错误 envelope）。

验收：pnpm typecheck/test/lint 全绿；Playwright/浏览器验证展开交互与字段可见；Postman 集合可跑；模块 README 更新。

## 收尾

- reviewer 独立复核两切片（重跑门禁 + 浏览器验证 + E2E 抽取时序佐证）。
- 端到端成本回归：对测试工作区跑一次 Profile Build，Trace 时间戳证明五域同刻开始。
- reporter 落报告；/docs-finalize 归类 094（预计 docs/fix/）。
