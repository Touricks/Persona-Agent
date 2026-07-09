# Chat 模块 LangChain + DeepAgents 迁移：五阶段开发计划

Status: Completed through Phase 5
Owner: Agent/runtime maintainers
Last Updated: 2026-07-03
Applies To: deepagent-runtime, provider-surface, contracts, db, worker, web trace view
Depends On: `./langchain-deepagent-complexity-analysis.md`（复杂度分析与风险底稿）, `docs/persona_memory_v10/architecture/techstack/04-deepagent-toolcall-runtime.md`, ADR-003, ADR-005, ADR-006
Supersedes: `docs/core/implementation/slices/chat_deepagent_calibration_v1.md` 的 D1 决策（ADR-008，2026-07-02 已落档）
Decision State: Implemented direction（U1/U2/U3 已确认；ADR-009~011 已由 P1 spike 落档；P2-P5 已完成验收）

## 0. 全局架构立场（各阶段共用，违反任一条即该阶段失败）

1. **Adapter seam，不重写边界**。`PersonaChatOrchestrator.generateReply({workspaceId,
   sessionId, userMessageId})` 公共签名与三个注入边界（`profileReader` / `provider`
   / `repository`）不变；LangChain 只替换内部"固定检索计划 + 单发 LLM"段。
2. **LangChain tool 是薄包装**：registry surface 校验（`allowedCallers` 含
   `persona_chat`、`dbWritePermission` 匹配）→ zod 输入解析 → 调注入的 reader →
   zod 输出解析 → trace 事件入缓冲 → 返回字符串块。agent 永不直连 Postgres。
3. **工具集从 registry allowlist 构造，不手写清单**：`deepagent.persona_chat_
   orchestrator.v1` 配置项改为被消费的真配置；不存在无 surface 的工具。
4. **status 三重强制不动**：`assessReplyStatusDecision` 纯策略 TS（模型只供
   signals）；`buildPersonaReplyGenerateInput` 无 status toolcall 即 throw；DB 层
   `requireReplyStatusToolCall` 原样保留。`personaChatFinalOutputSchema` 永不加
   `replyStatus`。
5. **无 checkpointer 作产品真值**：默认不用 checkpointer（每 job 单次 invoke，
   durability 由 outbox + BullMQ + 幂等持久化承担）；prebuilt 强制要求时用
   invocation 级 `MemorySaver` 用完即弃。禁 `PostgresSaver`、禁 LangSmith（worker
   preflight 断言 `LANGCHAIN_TRACING_V2` 未设）。
6. **运行时开关 + 永久确定性 fallback**：`PERSONA_CHAT_RUNTIME=fixed|langchain`；
   现固定计划重构为 `FixedPlanRetrievalStrategy` 永久保留为熔断路径。
7. **Trace 事件先缓冲、后事务**：LangGraph callback 事件在内存缓冲，循环结束后随
   消息在 `recordPersonaChatReplyForUserMessage` 单事务内落库；callback 内零 DB 写。
8. 普通聊天除 trace 外零 DB 写；每次 toolcall 过 registry 校验 + zod 解析并写
   trace；不得为使测试通过而修改既有测试断言（确需改动逐条说明理由）。

每阶段统一**回归尾栏**（验收报告固定末节）：`pnpm typecheck`、`pnpm test`、
`pnpm lint`、`git diff --check`、`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"`
生产路径扫描（test-only 边界 mock 逐条解释）、涉及模块 README 更新、Architecture
04 §11 gates 重跑。验收报告格式：逐条"标准 → 命令 → 输出摘录/trace id/截图路径"，
未满足项显式列"未满足 + 原因"，禁止综述式"全部通过"。

建议执行方式：一个阶段一个提示词、一次一个阶段（参照
`docs/audit/claude/验收标准提示词指导/20260702_2227.md` 的五段提示词骨架）。

---

## Phase 1 — 决策校准 + 依赖与 provider spike（复杂度 M）

### 目标

在任何生产代码变更前排除全部外部未知：端点 function calling 能力、模型适配方案、
harness 选型（deepagents vs createReactAgent）、zod v4/ESM/TS strict 兼容、版本
pin。产出正式推翻 D1 的 ADR 集。

### In scope

- Spike 脚本（明确非生产：`scripts/spikes/langchain-chat/`，不入 `pnpm test`/lint
  生产路径扫描，任何 apps/packages 不得 import）：
  - **Spike A — 端点 function-calling preflight**（`spike-a-preflight.ts`）：裸
    fetch 调 `${TEXT_BASE_URL}/responses`，请求体带 `tools` + `tool_choice`（Ark
    endpoint-id-as-model）。采集：是否返回 function-call output item；是否支持
    并行工具调用；`json_schema` strict 输出与 tools **组合**是否可用；3–6 轮循环
    的 token/延迟表现。**必须含中文 prompt 用例**。
  - **Spike B — ChatOpenAI 适配**（`spike-b-chatopenai.ts`）：`@langchain/openai`
    `ChatOpenAI({ useResponsesApi: true, configuration: { baseURL: TEXT_BASE_URL },
    model: TEXT_ENDPOINT_ID })`：`bindTools` 回环、最终步 `withStructuredOutput`
    （json_schema strict）、300s 超时对齐、错误类可映射到现有 retryable 分类。
  - **Spike C — harness 对练**（`spike-c-harness.ts`）：同一套 6 个假工具分别喂
    `createReactAgent` 与 `deepagents` `createDeepAgent`（空 builtins 配置）：
    recursionLimit/有界轮次可控性、白名单执行、`streamEvents`/callback 事件对
    trace 桥接的保真度；deepagents 专项：**dump 编译图 tool node 清单**，证明恰为
    注入工具、零内置。
  - **Spike D — 依赖审计**（pin 矩阵文档）：`langchain@1.x`、`@langchain/core`、
    `@langchain/langgraph`、`@langchain/openai`（`deepagents` 仅在 C 判采纳时）：
    zod ^4.4.3 peer 兼容矩阵、在仓库 tsconfig（TS ^6 strict +
    `exactOptionalPropertyTypes` + `verbatimModuleSyntax`、ESM、裸 .ts 导出）下
    编译验证、Node 22–25 支持、安装体积、供应链审查（lockfile 精确 pin、无
    postinstall 脚本）。
- ADR（落 `docs/persona_memory_v10/adr/`，编号顺延）：
  - ADR-008：Persona Chat toolcall loop 采用 LangChain 标准组件（正式推翻
    calibration slice D1）——**已于 2026-07-02 先行落档**，随附修改
    （calibration D1 标记、Architecture 04 §2 更新、decisions README 补行、
    技术栈文档重组进 techstack/ 子目录）已直接执行；P1 复核并补充 spike
    证据引用；
  - ADR-009：provider 适配方案（ChatOpenAI Responses 模式 vs 自研
    `ArkResponsesChatModel extends BaseChatModel` 包装现有 fetch client）——由
    Spike A/B 裁决；
  - ADR-010：LangGraph checkpointer 不作产品真值（checkpointMode: trace_only）；
  - ADR-011：deepagents 采纳/否决（kill criterion 判定记录，见复杂度分析 §5）。
- 版本 pin 政策：精确 pin，初期关闭这些包的自动升级。

### Out of scope

任何 `packages/*` / `apps/*` 生产源码变更；contracts；DB；prompt 内容。

### 关键决策与推荐

| 决策 | 推荐 | 逃生门 |
|---|---|---|
| harness（U1） | 先验证 deepagents（用户点名）；kill criterion 触发即否决，落 ADR-011，生产不装该依赖 | `createReactAgent` / `createAgent` |
| 模型适配 | Spike B 全过 → `ChatOpenAI + useResponsesApi` | 自研 `ArkResponsesChatModel` 复用现有 fetch client（超时/重试分类/本地 JSONL trace 沿用） |
| 端点完全无 function calling | **硬门：暂停，向用户确认**（外部 Provider Gate 政策，禁自行降级或 mock）；应急案（structured-output "retrieval plan" 伪工具循环）单独成 ADR 后才可续 | fixed 路径保持默认 |

### 交付物

`scripts/spikes/langchain-chat/spike-{a,b,c}-*.ts` + pin 矩阵与 spike 证据报告
（原始响应摘录）、ADR-008~011、calibration/Architecture 04/decisions README 更新。

### 验收标准（按证据层，每条 = 一条命令 + 一个预期输出）

- **Schema/静态**：
  - `pnpm ls zod --depth=10`（spike 工作区）→ 输出仅一个 zod v4 实例，无 v3 重复；
  - `pnpm typecheck`（spike 文件纳入 tsconfig 检查范围）→ exit 0。
- **单测**：N/A——spike 阶段显式声明不适用，不得静默跳过。
- **集成（scripted fake model）**：
  - 运行 Spike C 用永不停手的脚本化模型 → 输出转录显示在 maxRounds 强制停止；
  - **反向测试**：脚本化调用非白名单工具名 `write_file` → harness 以
    unknown-tool 路径浮出（非静默执行）；deepagents 组：编译图工具清单 dump 输出
    恰为 6 个注入假工具、零内置。
- **运行时（真 provider；开工前先过 `TEXT_BASE_URL`/`TEXT_ENDPOINT_ID`/
  `TEXT_API_KEY` preflight）**：
  - `tsx scripts/spikes/langchain-chat/spike-a-preflight.ts` → 响应摘录含
    function-call output item（**断言 output item 类型，不接受纯文本回复**），
    中文 prompt 用例同样命中；
  - `tsx .../spike-b-chatopenai.ts` → 转录显示 ChatOpenAI 对 Ark 端点完成一次
    完整 tool 回环（请求/响应 id 留档）。
- **浏览器**：N/A，显式声明。
- **强制暴露**：ADR-009 必须含"未能验证项"小节（如高负载下并行工具调用语义）。

### 回滚与复杂度

回滚 = 删除 spike 目录，零生产影响。**主风险**：Ark `/responses` 拒绝 `tools`
→ 全计划改形；这正是把它放在 P1 并设为硬门的原因。

---

## Phase 2 — 合同 + registry + 历史工具 DB reader（复杂度 S–M）

### 目标

在任何 LangChain 代码落地前，把 agent loop 所需的合同、注册表条目、历史读取
DB 层全部备齐。纯增量、与运行时无关，P1 结束后可与 P3 前期并行。

### In scope

- `packages/contracts/src/chat.ts`（zod v4 strict object）：
  - `getChatHistoryBlockInputSchema`：`{workspaceId, sessionId,
    beforeMessageId?, limit（上限 50）}`；输出**复用** `{profileBlock: string}`
    字符串块约定（`[HistoryBlock]` 包裹 + 注入 `blockId:` 行），避免动
    `personaReplyGenerateInputSchema.profileBlocks` 的 `usedProfileBlockIds`
    账目；
  - `personaReplySignalsSchema`：`{ambiguitySignals: string[],
    missingProfileSignals: string[], topicHint: string | null}`，数组长度与元素
    长度均有界（模型署名输入必须防灌爆）；
  - `replyStatusDecisionSchema` 增加溯源字段 `signalSource:
    'model' | 'regex_fallback'`（8 个 reason code 不变）；
  - `personaReplyGenerateInputSchema` 升 v2：增加 `historyBlocks: string[]`
    （有界）；`personaChatFinalOutputSchema` **不变**（用测试断言，而非评审口头
    确认）。
- `packages/provider-surface/src/index.ts`：
  - 新 read surface `persona.chat_history.read.v1`（`runtime: read_tool`、
    `dbWritePermission: none`、`allowedCallers: ["persona_chat"]`）；
  - 新 surface `persona.reply_signals.emit.v1`（`runtime: policy_tool`、
    `dbWritePermission: trace_only`）——模型在最终允许轮被 `tool_choice` 强制
    调用、交出 signals 的工具面，与 `persona.reply_status.assess.v1` 的锚定方式
    对称；
  - 新 prompt 条目 `prompt.persona.chat_agent.system.v1`（loop 系统提示词，id 与
    schema 本阶段注册，内容 P3/P4 落）；`prompt.persona.reply.generate.v2`
    （覆盖 history 使用规则）；
  - `deepagent.persona_chat_orchestrator.v1` 配置改写为**被消费**的形状：
    `{maxToolRounds, toolAllowlist:[6 surface id], checkpointMode:'trace_only',
    runtime:'langchain'|'fixed', recentHistoryTurnsInjected:10}`（混合历史策略：
    最近 10 轮直注，更早走工具）。
- `packages/db/src/persona-chat-read-repository.ts`：`getChatHistoryBlock` ——
  session 内查 `persona_chat_messages`（排除触发中的 user message 与直注窗口），
  newest-first 游标分页，确定性格式化；**跨 session/workspace 不匹配 → typed
  error（新增错误码，沿用 `PersonaChatReadRepositoryError` 家族），绝不返回空
  结果冒充无数据**。
- 需要时补 `persona_chat_messages (session_id, created_at)` 支撑索引迁移；不加新表。

### Out of scope

LangChain 依赖与运行时；prompt 内容调优；worker/UI。

### 关键决策与推荐

历史块输出形状：复用 `{profileBlock: string}` vs 新增独立字段——**推荐复用**
（共享格式化器 + `[HistoryBlock]` 标头），账目与 trace 摘要零改动。signals 交付
方式：必调工具（推荐，落在现有 tool_calls trace 里有天然锚点）vs 终轮结构化输出。

### 交付物

上述三文件改动 + vitest 套件 + `contracts`/`provider-surface`/`db` 模块 README
更新；可能的索引迁移。

### 验收标准

- **Schema/静态**：
  - 反向测试：`personaChatFinalOutputSchema.parse({messageText:"x",
    replyStatus:"answered"})` → **抛错**（status 永不进最终输出）；
  - `getChatHistoryBlockInputSchema` 传入多余键 → 抛错（strict）；
  - `pnpm typecheck` → exit 0。
- **单测**：
  - `personaReplySignalsSchema` 超界数组（如 100 条 ambiguitySignals）→ 拒绝；
  - registry 结构断言：对 `persona_chat` caller 可见、`runtime: read_tool` 的
    surface **恰为 5 元素集合**（`profile.read.workspace_roles.v1` /
    `profile.read.role_block.v1`（一个 surface 覆盖三 section）/
    `profile.read.relationship_block.v1` / `profile.read.topic_block.v1` /
    `persona.chat_history.read.v1`）——loop 白名单即这 5 个 read 工具 +
    `persona.reply_signals.emit.v1` 策略工具，仅此 6 个，写死集合断言；
  - 表驱动反向断言：遍历全部 surface，`dbWritePermission: 'workflow_control'`
    的条目 `allowedCallers` 一律不含 `persona_chat`；
  - registry 一 tool 一 active 条目 gate（Architecture 04 §11）继续通过。
- **集成（真 Postgres）**：
  - 种子 25 条消息的 session → `getChatHistoryBlock` 返回直注窗口之前的消息，
    顺序、游标翻页、blockId 注入均正确（断言消息序号结构，不断言内容措辞）；
  - **反向/负空间**：用另一 session 的合法 id 请求 → typed error（如
    `CHAT_HISTORY_SCOPE_VIOLATION`），零行泄漏；
  - 读操作前后（trace 表除外）全库行数不变。
- **运行时/浏览器**：N/A，显式声明。
- **回归尾栏**：全套。

### 回滚与复杂度

增量合同/surface 在 P3 消费前完全惰性，回滚 = 删除新增。**主风险**：历史块字符串
格式细微破坏 `usedProfileBlockIds` 账目——用共享格式化器 + `[ProfileBlock]` 同款
blockId 注入约定压制。

---

## Phase 3 — LangChain runtime 核心（复杂度 L，风险中心）

### 目标

agentic 主路径端到端存在，但躲在 `PERSONA_CHAT_RUNTIME`（默认仍 `fixed`）后面；
全部不变量被机械强制；trace 桥接写出与现有 `persona_chat_tool_calls` 完全一致的
行形状。

### In scope

- 重构 `packages/deepagent-runtime`（648 行单文件 → 模块化）：
  - `src/orchestrator.ts`：`PersonaChatOrchestrator` 公共 API 不变；内部按配置选
    `LangChainRetrievalStrategy` | `FixedPlanRetrievalStrategy`。固定策略是现有
    代码的**提取**（提取前先落 snapshot 测试：同 fixtures → 完全一致的检索计划与
    toolCalls 摘要，字节级等价）；
  - `src/langchain/model.ts`：按 ADR-009 产出模型工厂（`ChatOpenAI` Responses
    模式或 `ArkResponsesChatModel`）；含**进程级 function-calling 能力探针**
    （一次探测，缓存结果，失败即整机降级 fixed）；
  - `src/langchain/tools.ts`：6 个 `tool()` 包装，**从
    `deepagent.persona_chat_orchestrator.v1` 的 toolAllowlist 构造**；每个包装：
    surface 校验 → zod parse 输入 → 注入 reader → zod parse 输出 → trace 事件入
    缓冲 → 返回字符串；工厂保证"无 surface 即无工具"；
  - `src/langchain/agent.ts`：有界循环（`recursionLimit = maxToolRounds*2+2` +
    轮次计数 hook），最终允许轮 `tool_choice` 强制 `persona.reply_signals.emit`；
    未知/幻觉工具名 → 写 trace `status:'rejected'`，按配置续跑或转 fallback；
    **禁并行工具调用**（顺序执行，保 trace 顺序确定性）；工具执行错误 → 以错误
    内容 ToolMessage 回喂一轮，再错即转 fallback；
  - `src/langchain/trace-bridge.ts`：`BaseCallbackHandler`
    （`handleToolStart/End/Error`、`handleLLMStart/End`）→ 内存缓冲 → 现有
    `{toolName, toolKind, inputSummary, outputSummary, status}` 行 + agent 级
    trace 字段（`strategy`、`rounds`、`stopReason`、`fallbackReason`）。
    **callback 内零 DB 写**，全部随 `recordPersonaChatReplyForUserMessage` 单
    事务落库；
  - 流程保持：loop（检索 + signals）→ `assessReplyStatusDecision`（纯 TS，
    signals 来自模型，`signalSource='model'`；regex 助手仅 fixed 路径用）→
    status toolcall 记录 → `buildPersonaReplyGenerateInput`（v2，含
    historyBlocks）→ 最终生成（`withStructuredOutput` 或现有 provider 路径，
    产出过 `personaChatFinalOutputSchema`）→ 幂等持久化；
  - fallback 触发条件（穷举、写入 trace `fallbackReason`）：能力探针失败 /
    tool-use HTTP 错误 / 递归耗尽仍无 signals / 模型工具参数 zod 解析失败重试
    一次后仍失败。
- `apps/worker/src/dev-worker.ts`：读 env 选策略（默认 `fixed`）；worker preflight
  增加 `LANGCHAIN_TRACING_V2` 未设断言。
- 依赖按 P1 pin 矩阵精确落 `packages/deepagent-runtime/package.json`。
- `persona_chat_traces` 增加 `strategy`/`fallbackReason`/`rounds`/`stopReason`
  字段迁移（只增列，读侧兼容）。

### Out of scope

prompt 质量与中文行为（P4）；默认切换（P5）；UI；Postman/Playwright。

### 关键决策与推荐

工具错误处理：错误 ToolMessage 回喂给模型一轮恢复机会，再错转 fallback（推荐）
vs 立即中止。并行工具调用：**禁用**（trace 顺序确定性 > 并行收益）。

### 交付物

上述新文件结构、`dev-worker.ts` 接线、依赖 pin、scripted fake chat model 测试
基建（LangChain `FakeListChatModel` 式，仅存在于 `*.test.ts`）、迁移文件、
`deepagent-runtime`/`worker` README 重写。

### 验收标准

- **Schema/静态**：
  - `pnpm typecheck` 带新依赖 → exit 0；
  - `rg -n "deepagents" packages/ apps/ --glob '!*test*' --glob '!*.md'` →（若
    ADR-011 判否决）零命中；
  - `rg -n "write_todos|write_file|edit_file" packages/deepagent-runtime/src` →
    零命中。
- **单测**：
  - 固定策略提取 snapshot 等价：同 fixtures → 与提取前完全一致的检索计划输出；
  - status-lock：`buildPersonaReplyGenerateInput` 无 status toolcall → 抛错
    （既有断言不得修改）；
  - 轮次预算：永不停手的 fake model → 循环在 maxRounds 停止且
    `stopReason='max_rounds'`，并强制进入 signals/status 评估。
- **集成（真 Postgres，仅 provider 边界为 scripted fake model）**：
  - **不变量反向测试 ①**：fake model 发出 `merge_profile_patch` tool_call →
    该调用被拒、`persona_chat_tool_calls` 落 `status='rejected'` 行、
    `SELECT count(*) FROM persona_profile_blocks` 在整个回复流程前后**不变**
    （DB 层面后果断言）；
  - **反向测试 ②**：fake model 工具参数 zod 解析失败 → rejected + trace；
  - **结构断言 ③**：持久化 toolCalls 数组下标顺序与脚本化调用顺序完全一致，且
    `assess_persona_reply_status` 下标 < `generate_persona_reply` 下标；
  - **幂等 ④**：同一 `userMessageId` 二次 `generateReply` →
    `already_completed`，消息表仅一条 persona 回复；
  - **fallback 演练 ⑤**：模型工厂抛能力错误 → 回复仍经 fixed 计划产出、trace
    含 `fallbackReason`、消息行只写一次。
- **运行时（真 provider，显式 `PERSONA_CHAT_RUNTIME=langchain`；先过 TEXT_*
  preflight）**：
  - 从数据库捞一条真实 trace：`SELECT ... FROM persona_chat_traces WHERE id=...`
    → `strategy='langchain'`、`fallbackReason IS NULL`、tool_calls 含 ≥1 个
    **模型自选**的 read 工具与一次 `persona.reply_signals.emit` 调用（trace id
    写入验收报告）——此条专门防"fallback 静默成为主路径"。
- **浏览器**：N/A 本阶段，显式声明。
- **人工检查项（显式列出）**：回复主观质量；loop 系统提示词措辞评审。
- **回归尾栏**：全套（fake model 仅存在于 test 文件由 rg 扫描证明）。

### 回滚与复杂度

env 默认仍 `fixed`；删除 `src/langchain/` + 依赖即回到先前行为；策略缝合面保证
无共享路径突变。**主风险**：trace 桥接的事务时序（LangGraph 流式 callback vs 单
事务持久化）——以"缓冲后事务内落库、callback 零写库"为铁律压制。

---

## Phase 4 — 信号质量：模型署名 signals、relationship/topic 接通、中文 fixtures（复杂度 M）

### 目标

agentic 路径在两种语言下都**优于**固定计划：模型署名的
topicHint/ambiguity/missing-profile signals 取代英文正则成为主信号源；
relationship 与 topic 检索真实按需触发；中文 fixture 端到端通过（闭 G2/G4/G5/G6）。

### In scope

- `prompt.persona.chat_agent.system.v1` 内容：双语指令、工具选择指引（何时调
  relationship vs topic vs history）、signal 评分规则（何为歧义、澄清目标 ≤1）、
  中文 few-shot 示例（合成/脱敏示例，禁真实私聊语料入 prompt 工件，遵循
  Architecture 08 §8）；
- `inferTopicHint`/`detectAmbiguitySignals` 降级为 fixed 路径专用 fallback
  （`signalSource='regex_fallback'`）；langchain 路径不引用（import-graph 断言）；
- 工具 description 字段入 registry surface 元数据（`langchain/tools.ts` 从
  registry 读 description，保持 repository-controlled）；
- 中文 fixture 包 `packages/deepagent-runtime/src/__fixtures__/`：
  - 歧义：「那件事你怎么看？」（无 session 上下文可消解）；
  - counterpart 近确定性 fixture：消息明确点名已注册 counterpart 角色显示名
    （正确实现下模型几乎必然调 `get_relationship_profile_block`）；
  - 中文 topic：点名已种子化的 `topic_key` 中文话题；
  - 缺档：问及无任何 profile block 的领域；
  - 混合语言消息各一条；
- `assessReplyStatusDecision` 扩展消费 `personaReplySignals`（signals → 8 reason
  code 的映射表保持确定性 TS）；
- provider-gated eval harness：`scripts/eval/persona-chat-signal-eval.ts`（跑 N
  条 fixture 打真 provider，输出逐 fixture trace id + pass/fail 表；不入 CI 单测
  通道）。

### Out of scope

默认切换、UI、Postman/Playwright（P5）。

### 关键决策

signals 获取沿用 P3 的"最终轮强制工具调用"，本阶段只调 prompt 与 description，
不改机制。

### 交付物

registry prompt/description 增量、fixture 包、决策表测试、eval harness 脚本、
相关 README。

### 验收标准

- **Schema/静态**：prompt 注册且带版本（`pnpm test` 中 registry gate 断言）；6
  个工具 surface 均有 description 字段。
- **单测**：
  - 决策表：8 个 reason code 每个至少被一条 signals fixture 命中（结构覆盖断言）；
  - import-graph 断言：`rg -n "inferTopicHint|detectAmbiguitySignals"
    packages/deepagent-runtime/src/langchain/` → 零命中。
- **集成（fake model + 真 Postgres）**：
  - counterpart fixture：脚本化模型调 `get_relationship_profile_block` → 该
    blockId 出现在 `usedProfileBlockIds`（闭 G2/G6 的结构性证明）；
  - 歧义 fixture → `needs_clarification` 决策落库且 reason code 匹配、status
    toolcall 行存在。
- **运行时（真 provider，中文强制）**：
  - ① 中文歧义 fixture → 最终 status `needs_clarification` 且 `messageText`
    **恰含一个**澄清问句（结构检查：恰一个 `？`/`?` 结尾句；问句**贴切度**列为
    人工抽查项，不伪装可自动化）；
  - ② 中文 topic fixture → trace 显示模型自主调用 `search_topic_profile_block`
    且 topic blockId 入 `usedProfileBlockIds`；
  - ③ counterpart fixture → relationship blockId 入 `usedProfileBlockIds`；
  - ④ 上述三条 trace 一律 `strategy='langchain'`、`fallbackReason IS NULL`、
    `signalSource='model'`（防 fallback 假绿 + 防 regex 路径冒充）；每条 trace
    id 写入验收报告。
- **反向**：langchain 运行时全部运行时证据断言 `signalSource='model'`（英文
  regex 永不在该路径触发）。
- **人工检查项（显式）**：澄清问句贴切度；topicHint 语义准确性抽查 10 条 trace。
- **回归尾栏**：全套。

### 回滚与复杂度

prompt 是 registry 版本 pin 的，回退 = 回退版本；fixture 纯增量。**主风险**：
Ark 宿主模型中文 signals 弱/不稳 → status 决策抖动；缓解：eval harness 驱动
prompt 迭代 + 确定性决策层收敛爆炸半径（signals 只喂 TS 映射，永不自由裁量
status）。

---

## Phase 5 — 集成收口：默认切换、Trace UI、Postman、Playwright、全门（复杂度 M）

### 目标

LangChain 运行时成为默认生产路径（outbox → BullMQ `chat-response` →
`handleChatResponseTask` → agentic `generateReply`），全链路可观测、验收证据
齐备（闭 G1/G3 的产品面 + 原 Slice E 全部内容）。

### In scope

- `apps/worker/src/dev-worker.ts`：默认 `PERSONA_CHAT_RUNTIME=langchain`；provider
  gate preflight 扩展为 TEXT_* env + function-calling 能力探针，探针失败 → worker
  拒绝 provider-backed 工作并明确日志 fixed-fallback 姿态；
- job 失败语义审计：agent 循环各错误 → BullMQ retryable / `WorkerUnrecoverableError`
  / `failed_final` 映射表（递归耗尽且 fallback 也失败 → `failed_final`，绝不挂起）；
- Trace UI（web trace 视图）：渲染 agent-run 字段 `strategy` / `rounds` /
  `stopReason` / `fallbackReason` 与逐调用顺序 + fallback 率（**只读**，不新增
  聊天输入框外的自由文本输入，违者按 Testing policy 记录 `docs/logs/logs.md`）；
- Postman：复制 `docs/logs/postman/root.json` 到
  `docs/logs/postman/version/{YYYYMMDDHHmm}-chat-langchain-runtime.json`，新增：
  发送→轮询回复→取 trace 的 happy path、澄清 envelope、缺档 envelope、history
  工具可见的 trace 读取，含中文场景；变量保持通用（baseUrl/workspaceId/
  sessionId 等），零密钥；
- Playwright 多轮浏览器验证（服务重启后）：
  - 轮 1：中文 topic 问题 → 回复非空，trace 视图可见 topic 检索；
  - 轮 2：歧义追问 → 恰一个澄清问句渲染；
  - 轮 3：长种子会话中引用直注窗口（10 轮）之外的早期内容 → trace 断言
    `get_chat_history_block` 被调用；
  - 弱断言原则：结构 + 非空；"回复是否真正体现上下文"列人工抽查；
- 文档收口：本目录两文档状态更新、Architecture 04 §11 gate 清单执行留证、模块
  README 全量核对。

### Out of scope

记忆写入流、非 chat 模块、LangSmith/观测 SaaS。

### 关键决策与推荐

`PERSONA_CHAT_RUNTIME` env 覆盖**永久保留**为运维 kill switch（推荐），配季度
fallback 演练（fixed 路径跑 fixture 全绿）；不删除 fixed 路径。

### 交付物

worker 接线变更、Trace UI 变更、版本化 Postman 集合、Playwright spec、最终验收
报告（逐条"标准 → 命令 → 输出摘录/trace id/截图路径"，未满足项显式列出）。

### 验收标准

- **Schema/静态**：
  - 默认运行时常量由测试断言（default = `langchain`）；
  - `rg -n "mock|stub|fake" apps/worker/src packages/deepagent-runtime/src
    --glob '!*test*'` → 最终链路零命中。
- **单测**：agent 错误 → retryable/`failed_final` 分类映射表全覆盖。
- **集成（真 Postgres + 真队列，仅 provider 为 fake）**：
  - 全链路：outbox 行 → job → 回复行 → trace 行，单事务，幂等重放通过；
  - **反向**：重试耗尽 → 出站行 `failed_final`，无半截消息行。
- **运行时（真 provider，**默认配置、无 env 覆盖**——证明 default-on）**：
  - 经 API 发中文消息 → 收到回复；对应 trace `strategy='langchain'`、模型自选
    工具调用、signals toolcall、status toolcall、`fallbackReason IS NULL`
    （trace id 留档）；
  - 可用性不回归：故意使能力探针失败（如临时错误 endpoint）再发消息 → 回复仍经
    fixed fallback 交付，trace 含 `fallbackReason`（证据成对入报告）。
- **浏览器（Playwright）**：三轮场景逐轮截图 + trace id 存档于报告记录的路径。
- **反向/负空间**：
  - 经 API 用其他 session 的 id 探测历史 → typed error 浮出、零数据；
  - 整个 Playwright 运行前后 `SELECT count(*) FROM persona_profile_blocks`
    不变（普通聊天零长期记忆写入的 DB 级证明）。
- **回归尾栏 + 强制暴露**：全套 + 验收报告列出每一条未满足/人工检查项。

### 回滚与复杂度

回滚 = `PERSONA_CHAT_RUNTIME=fixed` 单 env 翻转，无需部署；outbox/队列不动，
在途 job 不受影响。**主风险**：延迟回归（3–6 轮模型调用 vs 现在 1 次，须在 300s
超时与 BullMQ 重试预算内）；缓解：轮次上限入 registry 配置、per-round 超时预算、
延迟入 trace 并在运行时证据断言阈值。

---

## 6. 排序与依赖

```text
P1（硬门：端点 tool-use 能力 + harness 选型 + ADR）
 └─> P2（合同/registry/DB，纯增量）──┐
 └────────────────────────────────────┴─> P3（runtime 核心，风险中心）
                                            └─> P4（信号质量与中文）
                                                  └─> P5（默认切换与收口）
```

- P2 可在 P1 出 ADR 后立即开始，与 P3 的文件重构前期并行；
- P3 开工前置门槛：P1 全部 ADR 落档 + P2 合同在当前分支且 `pnpm test` 通过 +
  TEXT_* provider preflight 可调通（任一不满足即暂停求助，禁 mock 绕过）；
- P4 依赖 P3 的 signals 机制；P5 依赖 P4 的中文运行时证据。

## 7. 与原 Slice A–E 的承接对照

| 原 slice | 承接位置 |
|---|---|
| Slice A（文档/ADR） | P1（ADR-008~011 + Architecture 04/decisions 更新） |
| Slice B（history 合同/registry/DB） | P2（原样吸收，含 limit≤50、窗口/分页/排除语义） |
| Slice C（按需 toolcall loop） | P3（bespoke 扩展改为 LangChain 实现，不变量与验收门全承接） |
| Slice D（topic 检索质量） | P4（top-N 候选与中文 topic 端到端并入信号质量阶段） |
| Slice E（trace/UI/验证收口） | P5（原样吸收 + agent-run 字段渲染） |

## 8. 明确非目标

同复杂度分析 §7：P0 无跨 session/workspace 历史读；普通聊天零记忆写；Trace
Console 只读；无新自由文本 UI 输入；不替换 Postgres 真值与 repository-controlled
合同；不引入 checkpointer 持久化与 LangSmith。
