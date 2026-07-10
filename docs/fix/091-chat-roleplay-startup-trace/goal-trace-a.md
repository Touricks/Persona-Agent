# GOAL — 切片 1（087-A）: Provider 模型调用可观测（MinIO 对象 + DB 引用行 + Console 懒加载）

设计真值: solution-discussion.md A1/A2/A3′/A4 + 主会话与用户的 A3′ 讨论结论。
现状背景: problem-survey.md §4（trace 盲区）、system-instructions-extracted.md（payload 长相）。
**不 commit。注意工作树已有 D4+D1–D3 未提交改动，不得回退或误动。**

## 目标行为（端到端）

聊天产生一次回复后，该 userMessage 的每次 provider 调用（langchain 检索环各轮 +
最终成稿）都留下: MinIO 一个 JSON 对象（完整 request/response + 元数据，密钥脱敏）
+ Postgres 一行引用（可查询元数据 + artifact URI）。Trace Console 消息详情页新增
「Provider 调用」区块: 列表展示引用行，点开某次调用懒加载对象渲染完整
instructions/input/tools/响应。非 chat 链路（profile-build 等）的调用不落此表。

## 工作项

### W1 契约与 DB（packages/contracts, packages/db）

1. contracts: `personaChatModelCallRefSchema`（DTO）+ list/payload 响应 schema。
   字段: id, workspaceId, sessionId, userMessageId, callSeq, callKind
   ("retrieval_loop"|"final_reply"), modelRef, status ("succeeded"|"failed"),
   httpStatus?, latencyMs, tokenUsage?(record), promptTemplateId?, policyVersion?,
   reasoningEffort?, thinkingType?, artifactUri?, payloadSha256?, payloadBytes?,
   truncated(boolean), errorMessage?, createdAt。
2. db migration `0015_persona_chat_model_call_refs.sql`: 建表
   persona_chat_model_call_refs（列与 DTO 对应，snake_case; 主键 id text;
   索引 (workspace_id, session_id, user_message_id, call_seq)）。schema.ts 同步。
   遵循既有 migration/schema/parity 模式（db:check 有 parity 校验）。
3. db 新仓库 `persona-chat-model-call-repository.ts`（**独立于 SELECT-only 的
   trace-console-repository**）: `insertModelCallRef`（幂等按 id）、
   `listModelCallRefs({workspaceId, sessionId, userMessageId})`（按 call_seq 升序）、
   `getModelCallRef({workspaceId, id})`（scope 校验: workspace 必须匹配）。

### W2 归属上下文 + hook（apps/worker）

1. 新模块 `provider-call-context.ts`: AsyncLocalStorage<{workspaceId, sessionId,
   userMessageId, nextSeq(): number}>（seq 计数器挂在 store 上，同一次 generateReply
   内跨 loop/final 递增）。chat-response-handler 在调 orchestrator.generateReply 前
   `run(...)` 包裹。
2. 新模块 `provider-model-call-trace-hook.ts`: ArkCallTraceHook 实现——
   - `getStore()` 无上下文 → 直接 return（非 chat 调用不落）;
   - 门控 env `PERSONA_PROVIDER_TRACE` = "off"(代码默认)|"meta_only"|"full";
   - full: redactSecrets（复用/提炼 local-model-call-trace.ts 的实现）后组
     payload JSON {request, response?, error?, meta:{modelRef, endpointPath,
     durationMs, status, httpStatus, traceContext, completedAt}}，
     put 到 ArtifactStore，key =
     `model-calls/{workspaceId}/{sessionId}/{userMessageId}/{seq}-{kind}.json`;
     **先 put 成功再 insert 引用行**; put 失败 → 降级只写引用行（artifactUri 空）;
   - meta_only: 只写引用行;
   - callKind: traceContext.providerSurfaceId === "persona.reply.generate.v1"
     → "final_reply"，否则 "retrieval_loop";
   - reasoningEffort/thinkingType 从 requestBody 提取（reasoning.effort /
     thinking.type，缺省 null）; payload 超 512KB → 截断 request.input 与 response
     并置 truncated=true;
   - 全程 try/catch，任何失败只 console.warn，绝不抛出。
3. hook 接线:
   - 最终成稿: persona-chat-reply-provider 的 onCall 由单一 local-JSONL hook 改为
     组合 hook（本地 JSONL 行为保持 env 门控不变 + 新 model-call hook）;
   - 检索环: ArkResponsesChatModel 增可选 onCall（构造透传给内部
     new ArkResponsesClient(config, {onCall})，bindTools 保留），dev-worker 创建
     chat 模型时传入组合 hook; **profile-build 模型不传**（非 chat，且 ALS 无上下文
     双保险）。dev-worker 装配 ArtifactStore（复用 object-store 的 config loader，
     参考 apps/api/src/runtime-services.ts 的装配方式）与 db 仓库注入 hook。
   - 检索环 traceContext: dev-worker 给 chat 模型绑一个静态 traceContext
     {providerSurfaceId: "persona.reply_signals.emit.v1", promptTemplateId:
     resolveActivePrompt("persona.reply_signals.emit.v1").promptTemplateId,
     policyVersion: 同上}（ArkResponsesChatModel 增可选绑定项，_generate 调
     generateWithTools 时透传）。
4. `.env.example` 增 `PERSONA_PROVIDER_TRACE`（注释三档语义，建议 dev 用 full）。

### W3 API 读路径（apps/api）

trace-console 路由族新增两个 GET（挂进既有 routes/trace-console.ts 与
trace-console-service.ts; 服务读 W1 仓库与 ArtifactStore——注明该服务的
「SELECT-only + 只读对象 get」边界）:
1. `GET /workspaces/:workspaceId/trace-console/chat/:sessionId/:userMessageId/model-calls`
   → { modelCalls: ref[] }；
2. `GET .../model-calls/:callId/payload` → ref 行 scope 校验后 store.get(artifactUri
   对应 key)，返回 {ref, payload}; 对象缺失/URI 空 → 200 + {ref, payload: null,
   reason: "payload_missing"}（引用悬空优雅降级），不 404。

### W4 Web（apps/web）

1. Next 代理路由两条（镜像 W3，循 app/api/workspaces/[workspaceId]/trace/chat/
   既有 proxyPersonaMemoryApiRequest 模式）。
2. trace-console-client.ts 增两个 fetcher + zod parse。
3. TraceConsoleChatDetailView 新增「Provider 调用」区块（消息详情页）:
   - 列表: seq、kind、modelRef、status、latencyMs、token 计数、
     reasoningEffort/thinkingType、payloadBytes; 引用行来自 list 端点，
     随 detail 页加载;
   - 点开一行 → 懒加载 payload 端点 → 渲染: instructions 原文（等宽、pre-wrap、
     可折叠）、input 消息数组（美化 JSON）、tools 名称清单（schema 折叠）、
     响应 output 文本、error（若有）; payload_missing → 显示「payload 未存储
     （门控 meta_only 或对象缺失）」;
   - 区块头挂「调试视图 · 含画像与 prompt 正文」标识; **该区块内容不经
     redactTraceSummary**（设计意图即展示正文）;
   - 文案遵循该文件既有 i18n/文案模式。

### W5 测试

- db: 仓库 CRUD + scope 校验 + 幂等（进 db:check 套件）;
- worker: hook 单测——无 ALS 上下文跳过、meta_only/full 两档、put 失败降级引用行、
  永不抛出、seq 递增与 kind 判定、redact 生效、effort/thinking 提取; context 模块
  单测（run 内外 getStore）; 适配器 onCall 透传（循 model.test.ts fetch-mock 风格）;
- api: 两端点测试（含 payload_missing 分支、跨 workspace scope 拒绝）;
- web: client parse 测试（循既有 trace-console-client 测试模式，若无则新建轻量）。

### W6 明确不做

- 不动既有 persona_chat_traces/tool_calls/证明面板/脱敏逻辑;
- 不做 presigned URL、不做 payload 全文搜索、不做保留策略自动化（生命周期规则
  后续 chore）; 不迁移 local JSONL hook（保持现状）;
- 不做 profile-build 链路的同等观测。

## 门禁与汇报

typecheck + lint + contracts/db（db:check 真库）/worker/api/deepagent-runtime 相关
测试 + web 构建或其测试（循仓库既有 web 门禁命令）全绿。汇报: 文件级清单、
关键接缝说明（hook 组合、ALS、适配器透传）、门禁原文摘要、规格未覆盖点只报不改。

## 验收（reviewer）

1. W1–W5 逐条 pass/fail;
2. 运行时端到端: PERSONA_PROVIDER_TRACE=full 起 worker（防旧 worker 抢队列，同前次
   流程），07101623Test 新会话发一条消息 → 查 persona_chat_model_call_refs 有
   retrieval_loop N 行 + final_reply 1 行、MinIO 对象存在且 JSON 含 instructions
   （v4 四层、无语感样本段）、reasoningEffort=medium（final）与 thinking 缺省/disabled
   （loop）; Console 页面（起 web）打开该消息 trace 详情，「Provider 调用」区块
   点开 final_reply 能看到完整 instructions 正文;
3. profile-build 跑一次（或以 ALS 单测证据替代）确认不落 chat 引用表;
4. meta_only/off 档位行为（单测证据即可）;
5. 既有 trace console 功能与 084/reply-status 测试无回归。
