# 087 解决方案讨论稿

状态: 待用户裁决。前置阅读: problem-survey.md。

## 总体切片顺序

诊断依赖可见性，所以先修 Trace（A），用升级后的 Trace 复现 image4 拿到实际 payload，
再做 Roleplay 矫正（B）并用同一 Trace 验收。

- 切片 1（A）: Provider 请求可观测——捕获、落库、API、前端展示。
- 切片 2: 复现 image4，用新 Trace 确证 H1–H4，产出根因结论（纯诊断，不改行为）。
- 切片 3（B）: Roleplay 矫正（按根因裁剪）+ 回归验证。

## A. Trace 升级: provider 请求全量可见

### A1. 捕获点（无争议）

统一接缝 = `ArkResponsesClient.onCall` hook，两条路径都收敛于此:

1. 检索环: `ArkResponsesChatModel`（langchain/model.ts:45）构造 client 时补传 onCall hook，
   并给 `generateWithTools` 补 traceContext（loop prompt 模板 id 等）。
2. 最终回复: 已有 hook 位（persona-chat-reply-provider.ts:73），改为「本地 JSONL + DB」双写
   或组合 hook。

### A2. 会话归属（设计点）

hook 事件里没有 workspaceId/sessionId/userMessageId。两个方案:

- **方案 a（推荐）: worker 侧 AsyncLocalStorage 调用上下文。**
  chat-response-handler 在调用 `orchestrator.generateReply` 前
  `providerCallContext.run({workspaceId, sessionId, userMessageId}, ...)`，
  hook 读 ALS 补归属。零契约改动，loop 与最终回复自然同一上下文；
  其他 job（profile-build）无上下文时按「未归属」处理或不落 chat 表。
- 方案 b: 把 ids 显式穿透 PersonaReplyGenerateInput / model adapter 接口。
  类型安全但侵入 contracts 与 deepagent-runtime 接口，且 loop 路径要改 LangChain 适配器签名。

### A3. 存储（设计点）

> **A3′ 修订（2026-07-10 用户提议，采纳）**: payload 不落 Postgres jsonb，改走
> **MinIO 对象 + DB 引用行**——复用 packages/object-store 既有 ArtifactStore 抽象
> （S3/local 双驱动，apps/api 已消费）。每次模型调用一个 JSON 对象
> （key: `model-calls/{workspaceId}/{sessionId}/{userMessageId}/{seq}-{kind}.json`，
> 内容: 完整 request/response + model + **reasoning/thinking 参数**（补 D4 的
> effort 无轴缺口）+ 时延 + token usage，redactSecrets 后上传）; DB 引用表只存
> 归属 id、call_seq/kind、model_ref、status、latency、token 计数、prompt 版本、
> reasoning/thinking 参数、artifact URI、sha256、bytes、truncated。
> 写序: 先 put 对象成功再插引用行（对象孤儿无害，桶生命周期清理; 引用悬空前端
> 优雅降级「payload 缺失」）; hook 全程 best-effort 不阻断回复。
> 读路径: Trace Console API 代理 get（不发 presigned URL 给前端），列表读引用行、
> 点开懒加载对象——payload 不进 detail 主查询。
> 门控映射: off（prod 默认）/ meta_only（只写引用行）/ full（引用+对象，dev 默认）。
> 原则: 「不打开对象就能回答的问题」的字段都留在 DB; **只有大 blob 进 MinIO**，
> 既有 persona_chat_traces/tool_calls 审计表不迁移不改动。
> 下方原 jsonb 表设计保留作历史备案（superseded）。

原方案（superseded）: 新表 `persona_chat_model_calls`（与 084「chat 行不存正文」决策隔离——正文进独立 debug 表，
不碰 persona_chat_messages/traces 的既有口径）:

| 列 | 说明 |
|----|------|
| id, workspace_id, session_id, user_message_id | 归属（user_message_id 建索引） |
| call_seq | 同一 userMessage 内递增（loop 第 1..N 轮、最终回复） |
| call_kind | retrieval_loop \| final_reply（由 traceContext.providerSurfaceId 推导） |
| endpoint_path, model_ref, status, http_status, latency_ms | 传输元数据 |
| prompt_template_id, policy_version, json_schema_id | traceContext 透传 |
| request_body jsonb | 完整请求（复用 redactSecrets 脱敏后） |
| response_body jsonb | 完整响应（见 A5 开关） |
| created_at | |

写入时机: **hook 内即时 best-effort insert，独立于回复事务**——失败调用（正是最需要诊断的）
也能留痕；插入失败只 warn 不阻断回复（与现有本地 JSONL hook 的 catch-all 语义一致）。

### A4. API + 前端

- Fastify: `GET /workspaces/:wid/trace-console/chat/:sessionId/:userMessageId/model-calls`
  （挂进现有 trace-console 只读路由族，SELECT-only 口径不变）。
- Next 代理路由同构。
- UI: TraceConsoleChatDetailView 新增「Provider 请求」区块，按 call_seq 列出:
  - 标头: call_kind + 轮次 + modelRef + latency + status；
  - 展开: instructions 原文（等宽、可折叠、按【卡片】分段渲染）、input 消息列表
    （user JSON 美化展示）、tools 名称列表（schema 可折叠）、响应 output_text、token usage。
  - 该区块**明确豁免** `redactTraceSummary`（设计意图就是展示 prompt 正文），
    区块头挂「debug 视图，含画像正文」标识。

### A5. 门控与体量（设计点，含开关建议）

- 完整 instructions 含全部身份卡片 + 检索块，单调用 5–50KB，loop 每轮翻倍累积。
- 建议 env `PERSONA_PROVIDER_TRACE_DB`:
  - `full`（dev 默认）: request+response 全存；
  - `request_only`: 只存请求（响应正文已由 persona message 承载真值）；
  - `off`（prod 默认位）: 不落库，仅保留现有摘要 trace。
- 保留策略: 起步用体量兜底（单行 request_body 超 256KB 截断标记 truncated），
  周期清理（如仅保留最近 14 天或每 session 最近 N 条）列为后续 chore，不阻塞本切片。

### A6. 明确不做

- 不动 persona_chat_messages / persona_chat_traces 既有 schema 与 084 无损性口径；
- 不引 LangSmith（ADR-010 禁令不变）；
- 不做 profile-build 路径的同等升级（provider_traces 摘要现状够用，需要时另立 issue）。

## B. Roleplay 矫正（候选项，等切片 2 根因确证后裁剪）

### B1. 世界观卡片补「新对话」契约（对应 H2，低成本高确定性，建议无论如何都做）

`composePersonaIdentity` 世界观卡片增加一段，明确:
1. 这是一段**全新**的文字对话，不是源材料场景的延续或重演；
2. 不复述源对话台词、不重启源场景（如面试流程），除非对方明确要求；
3. 回复与当前媒介一致（文字聊天，不出现「能听得见吗」类语音台词）。

### B2. 语感样本供给收敛（对应 H1）

候选做法（按侵入度排序）:
1. 仅改标签措辞: 语感样本标签强化为「仅用于体会节奏与用词，任何连续片段不得出现在回复中」；
2. 首轮（无历史）时身份卡片**不带**语感样本段（场景台词最易在冷启动被回放；有历史后风格已被对话锚定）；
3. 抽取/渲染阶段过滤场景强绑定例句——判定困难，不建议。

### B3. 最终生成 reasoning effort 提升（对应 H2 的服从性问题）

`reasoningEffort: "minimal"` → `"low"`（persona-chat-reply-provider.ts:97）。
反照搬是约束服从类任务，minimal 档最容易失守；代价是延迟/费用小幅上升，可 A/B 后定。

### B4. v3 prompt 补丁（若 trace 证明 v3 在跑但仍失守）

在 v3 基础上出 v4: 把「不重演源场景」「媒介一致」从世界观卡片同步进 taskPrompt
（system 双锚点），保持 v3 既有反照搬条款。走 active-versions 绑定切换，可 AI_PROMPT_OVERRIDES 回滚。

### B5. 若 H4 成立（role_profile 把场景写成身份）

属 profile-build 抽取域，另立 issue（改 profile-extract-section 的 role_profile 指引 +
重建画像验证），不并入本 fix。

## 验收标准（草案）

1. 新建会话发送 "Hi"/「你好」，Trace Console「Provider 请求」能看到 loop 各轮与最终回复的
   完整 instructions/input/tools（A 切片验收）。
2. image4 同 persona 复现: 回复以该人格身份与风格回应问候，无源台词逐字复述、无媒介错位
   （B 切片验收，用 A 的视图取证）。
3. 既有 trace 摘要视图、084 无损性测试、reply-status 证明链不回归。

## 待用户裁决的问题

1. A5 的默认档位: dev 用 `full` 还是 `request_only`？（推荐 full，研究期诊断价值优先）
2. A2 采用 ALS 方案 a 是否接受？（推荐 a；若坚持显式穿透则工期 +）
3. B1+B3 是否作为「无论根因」的默认动作先行？（推荐是，B2/B4 等切片 2 证据）
4. 切片 2 需要一次真实复现（本地起 worker + provider），confirm 环境可用性。
