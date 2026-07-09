# Chat 模块引入 LangChain + DeepAgents 标准组件：复杂度分析

Status: Proposed analysis
Owner: Agent/runtime maintainers
Last Updated: 2026-07-02
Applies To: Persona Chat runtime, deepagent-runtime, provider-surface, contracts, db, worker
Depends On: `docs/core/implementation/slices/chat_deepagent_calibration_v1.md`, `docs/persona_memory_v10/architecture/techstack/04-deepagent-toolcall-runtime.md`, `docs/persona_memory_v10/architecture/techstack/08-prompt-tool-surface-registry.md`, ADR-003, ADR-005, ADR-006, ADR-008
Related: `./langchain-deepagent-migration-plan.md`（五阶段开发计划）
Decision State: Accepted direction（U1/U2/U3 已确认，见 §1.1；ADR-008 已落档）

## 1. 目的与结论摘要

本文分析将 Persona Chat 从自研 orchestrator 迁移到 LangChain + DeepAgents 标准组件
（JS/TS 生态：`langchain` 1.x、`@langchain/core`、`@langchain/langgraph`、
`@langchain/openai`、`deepagents` npm 包）的复杂度，作为
`chat_deepagent_calibration_v1.md` 中 D1 决策（"不引入 LangChain，扩展自研
orchestrator"）的推翻依据与替代路线的风险底稿。

**结论摘要**：

1. 这是一次**真正的框架引入**，不是组件替换——全仓当前零 langchain/langgraph/
   deepagents/openai 依赖，现有 "DeepAgent" 命名只是架构愿景，运行时是一个 648 行
   的确定性 TypeScript 类加一次裸 fetch 模型调用。
2. 总体复杂度为**中高（M–H）**，风险高度集中在两点：**provider 适配**（Ark 风格
   Responses 端点的 function calling 能力未验证，评级 H）与**测试举证**（五层证据
   × 反向测试 × 中文 fixture，评级 H）。不变量本身因已有三重强制而风险可控（M）。
3. 可行的迁移形态是 **adapter seam**：`PersonaChatOrchestrator.generateReply` 公共
   签名与三个注入边界（profileReader / provider / repository）不变，仅用 LangChain
   agent loop 替换内部"固定检索计划 + 单发 LLM"段；registry、contracts、Postgres
   真值全部保持 repository-controlled。
4. `deepagents` 包与本场景存在**结构性张力**（内置 write/filesystem/planning 工具
   对抗只读白名单不变量），建议以阶段一 spike 门决，见 §5。

### 1.1 已确认决策（2026-07-02 用户确认）

| # | 决策 | 确认结果 |
|---|---|---|
| U1 | harness 默认取向 | spike 先验证 `deepagents` 包；kill criterion 任一触发则改用 `createReactAgent`——这是封装层级下移而非能力降级（两者最终都是有界 ReAct 工具循环），P2–P5 完全同构，仅 `langchain/agent.ts` 构造不同（§5） |
| U2 | 与 calibration 文档 D1 的关系 | 已直接修改：ADR-008 落档、Architecture 04 §2 与 slice 文档 D1 更新、`docs/core/decisions/README.md` 补行；技术栈文档重组进 `techstack/` 子目录一并在 ADR-008 点出 |
| U3 | 文档语言 | 中文为主，代码标识符/路径/命令/surface id 保持英文 |

## 2. 现状勘察（2026-07-02，已核实代码位置）

### 2.1 现状与"DeepAgent 目标形态"的真实距离

| # | 事实 | 证据 |
|---|---|---|
| F1 | 全仓无任何 LLM 框架依赖：无 langchain / @langchain/* / deepagents / openai / ai SDK；`pnpm-lock.yaml` 无命中 | 根/各包 `package.json` |
| F2 | `PersonaChatOrchestrator` 是 648 行单文件确定性类；公共 API 仅 `generateReply({workspaceId, sessionId, userMessageId})`，注入三边界 `profileReader` / `provider` / `repository` | `packages/deepagent-runtime/src/index.ts:144-254` |
| F3 | 检索是固定计划：恒定 `list_workspace_roles` + 3 个 role section + 英文关键词猜 topic；模型从不选择工具，LLM 全程只被调用一次（最终回复） | `packages/deepagent-runtime/src/index.ts:256-348` |
| F4 | `get_relationship_profile_block` 已注册、DB 已实现，但固定计划从不调用 | `index.ts:370-377`，`packages/db/src/persona-chat-read-repository.ts` |
| F5 | status 决策是纯策略代码（ambiguity → needs_clarification；missing → insufficient_profile；否则 answered），不是模型调用 | `index.ts:462-490` |
| F6 | status-lock 不变量**双重强制**：runtime 层 `buildPersonaReplyGenerateInput` 无 status toolcall 即 throw（`assertReplyStatusToolCall`）；DB 层 `recordPersonaChatReplyForUserMessage` 事务内 `requireReplyStatusToolCall` 缺失/不匹配即 throw | `index.ts:417-429,531-539`；`packages/db/src/persona-chat-trace-repository.ts` |
| F7 | provider 是裸 fetch 调 `${TEXT_BASE_URL}/responses`（OpenAI Responses API 形态、Ark 风格 endpoint-id-as-model、strict `json_schema` 输出、单发非流式），**请求体从未包含 tools / tool_choice / function 字段** | `apps/worker/src/persona-chat-reply-provider.ts:192-226` |
| F8 | `inferTopicHint` / `detectAmbiguitySignals` 是英文硬编码关键词/正则；中文输入全线失效（对应审计 G4/G5） | `index.ts:572-598` |
| F9 | Registry 有 6 个 chat surface（4 read + 1 policy + 1 provider），带 `allowedCallers` / `dbWritePermission` / `redactionPolicy`；`deepagent.persona_chat_orchestrator.v1` 配置项存在但 runtime **未消费**（纯描述性元数据） | `packages/provider-surface/src/index.ts:552-605,607+` |
| F10 | 工具输出为字符串块约定：`{profileBlock: string}`，DB 层注入 `blockId:` 行供 `extractProfileBlockIds` 正则回收；`personaChatFinalOutputSchema` status-free | `packages/contracts/src/chat.ts:85-94`，`persona-chat-read-repository.ts:270-278` |
| F11 | 链路：durable outbox（`queue_outbox`，确定性 job id）→ BullMQ `chat-response` → `handleChatResponseTask` → `generateReply`；同一 `userMessageId` 幂等（`already_completed`）；job 耗尽 → `failed_final` | `apps/worker/src/dev-worker.ts:42-99`，`chat-response-handler.ts` |
| F12 | 技术栈约束：ESM 全仓、Node >=22 <26、TS ^6.0.3 strict（`exactOptionalPropertyTypes` + `verbatimModuleSyntax`）、各包导出裸 `.ts` 无构建、zod ^4.4.3、vitest 4、pnpm 9 | 根 `package.json`、`tsconfig.json` |

### 2.2 与审计缺口（G1–G7）的映射

`chat_deepagent_calibration_v1.md` §2.2 的 G1–G7 全部由本方案承接：G1（固定计划
→ 模型按需 toolcall loop）、G2（relationship 从不检索 → loop 内模型自选）、G3
（无历史工具 → 新增 `get_chat_history_block` + 混合注入）、G4/G5（英文硬编码 →
模型署名 signals + 中文 fixture）、G6（无 RoleResolver 行为 → loop 内基于
`list_workspace_roles` 解析 counterpart）、G7（无 LangChain harness → 本方案主体，
即推翻 D1）。

## 3. 目标运行时形态（LangChain 版）

```text
user message
-> chat-response queue -> PersonaChatOrchestrator（公共签名不变）
-> 策略选择: LangChainRetrievalStrategy | FixedPlanRetrievalStrategy（永久熔断路径）
-> LangChain agent loop（有界轮次，工具白名单恰 6 个 = 5 只读 + 1 signals 策略工具）:
     list_workspace_roles
     get_role_profile_block(section ∈ 三 section)
     get_relationship_profile_block
     search_topic_profile_block
     get_chat_history_block(混合: 最近10轮直注 + 工具取更早)   <- 新
     persona.reply_signals.emit（最终轮 tool_choice 强制，模型交出 signals）
-> assessReplyStatusDecision（纯策略 TS，模型只供 signals；ADR-005 不变）
-> persona.reply.generate.v2（locked status + blocks + history）
-> 校验后的 final output -> 单事务持久化 message + tool_calls + trace
```

保持的不变量：每次 toolcall 过 registry 校验 + zod 解析并写 trace；status 先于
最终生成锁定；final schema 永不含 `replyStatus`；普通聊天除 trace 外零 DB 写；
Postgres 是产品真值；LangChain/LangGraph 任何状态（checkpointer、LangSmith）
不成为产品真值（ADR-006 延伸）。

## 4. 逐维度复杂度评级

| 维度 | 评级 | 论证 |
|---|---:|---|
| 依赖引入 | **M** | 新增 4–5 个 pinned 包（`langchain`、`@langchain/core`、`@langchain/langgraph`、`@langchain/openai`，可能加 `deepagents`），全部 ESM-only 需在 TS ^6 strict + `verbatimModuleSyntax` + 裸 .ts 导出的消费模式下验证；zod ^4.4.3 与 LangChain tool schema 的 peer 兼容矩阵必须 spike（LangChain 历史上深度绑定 zod 3，新版 @langchain/core 支持 v4 但版本组合需实测）；供应链审查（lockfile 精确 pin、无 postinstall 脚本）。风险面明确、全部可在 P1 一次性排除。 |
| Provider 适配 | **H** | 最高风险维度。三个未知叠加：(a) Ark 风格 `/responses` 端点是否支持 `tools`/function calling 完全未验证——现有代码从未发送过；(b) `@langchain/openai` 的 `ChatOpenAI` 默认打 chat/completions，Responses 模式（`useResponsesApi`）对 endpoint-id-as-model + 非 OpenAI 宿主的兼容性未证；(c) json_schema strict 输出与 tools 的**组合**行为未知。若 (a) 失败整个方案改形（见 §6 风险 R1）；若仅 (b) 失败则自研 `BaseChatModel` 包装现有 fetch client（工作量真实但可控，现有 `persona-chat-reply-provider.ts` 的超时/重试分类/本地 JSONL trace 可复用）。 |
| 不变量保持 | **M** | status-lock 已三重强制（策略 TS + input-builder throw + DB 事务内校验），LangChain 层无论怎么失控都触不到最后防线；白名单靠"工具集从 registry allowlist 构造而非手写"+ `allowedCallers`/`dbWritePermission` 校验包在每个 tool 包装内。工作量在**用反向测试证明**（伪造 write 工具请求 → 拒绝 + DB 行数不变），不在重实现。 |
| Trace 桥接 | **M–H** | 事件到行的映射本身直白（`handleToolStart/End/Error` → `persona_chat_tool_calls` 的 `{toolKind, inputSummary, outputSummary, status}`）；难点在**事务时序**：现有持久化是 `recordPersonaChatReplyForUserMessage` 单事务一次写入，而 LangGraph callback 是流式逐事件触发。必须在内存缓冲全部 trace 事件、循环结束后随消息一并入事务，**绝不在 callback 内直接写库**——否则幂等与 status-lock 的 DB 校验全部失效。禁 LangSmith（`LANGCHAIN_TRACING_V2` 必须未设，worker preflight 断言）。 |
| 测试 | **H** | 验收方法论（`docs/audit/claude/验收标准提示词指导/20260702_2227.md` §3）要求五层证据 × 不变量反向测试 × 中文 fixture × "证明主路径非 fallback"。需要新建 scripted fake chat model 基建（LangChain `FakeListChatModel` 式脚本化模型，驱动集成层反向测试）；运行时层每条证据都要捕获真实 trace id 并断言 `strategy='langchain'` + `fallbackReason=null`。这是全计划中人力最重的持续投入。 |
| 运维 | **M** | `PERSONA_CHAT_RUNTIME=fixed|langchain` env 开关 + `FixedPlanRetrievalStrategy` 永久保留 = 单变量回滚，不需部署。新故障模式（轮次耗尽、能力探针失败、模型工具参数解析失败）必须映射进现有 BullMQ retryable/`failed_final` 语义，不允许挂起。多轮循环（3–6 轮模型调用 vs 现在 1 次）的延迟预算要在 300s 超时与 BullMQ 重试预算内显式管理。 |

## 5. deepagents 包 vs 纯 langgraph 两案对比（U1，spike 门决）

| 对比项 | 方案 A：`deepagents` 包（`createDeepAgent`） | 方案 B：`@langchain/langgraph` `createReactAgent` / langchain 1.x `createAgent` |
|---|---|---|
| 与用户诉求 | 直接满足"deepagents 标准组件"点名 | 属"langchain 标准组件"，非 deepagents 品牌 |
| 内置能力 | planning（`write_todos`）、虚拟 filesystem（`ls`/`read_file`/`write_file`/`edit_file`）、subagents、默认 state backend | 纯 ReAct 工具循环 + recursionLimit，无附加内置 |
| 与不变量的关系 | **结构性张力**：内置 write/filesystem 工具正对着"6 只读工具白名单 + 除 trace 零 DB 写"；必须证明可**完全排除**（编译图 tool node 清单恰为注入的 6 工具、零内置） | 天然贴合：工具集即传入集，无需排除证明 |
| 对本场景的增益 | 6 个只读工具、3–6 轮的短循环用不到 planning/subagents；增益存疑 | 覆盖全部目标需求 |
| 依赖面 | +1 包及其传递依赖，版本更年轻 | 更小、更成熟 |
| 判定方式 | P1 Spike C：`createDeepAgent` 空 builtins 配置 → dump 编译图工具清单；同套 6 假工具与 createReactAgent 对练轮次控制/trace 事件保真度 | 同一 spike 的对照组 |

**Kill criterion（触发任一即否决方案 A，落 ADR "evaluated-and-rejected"，生产不装
`deepagents` 依赖）**：

1. 内置工具无法完全排除（编译图内出现任何非注入工具节点）；
2. 对练未显示出可测量的行为/工程增益（轮次控制、trace 保真、代码量）；
3. zod v4 / TS ^6 strict 下类型或运行时不兼容且无官方修复路径。

若方案 A 存活，`deepagents` 以"空 builtins + 仅注入 6 工具"形态采用；两案的
P2–P5 完全同构（差异只在 `langchain/agent.ts` 一个文件的构造函数）。

## 6. Top 5 风险与缓解

| # | 风险 | 后果 | 缓解 |
|---|---|---|---|
| R1 | Ark `/responses` 端点不支持（或部分支持）function calling | 方案整体改形 | P1 Spike A 作为**硬门**：裸 fetch 带 `tools` 实测，含中文 prompt 必须返回 function-call output item；完全不支持 → 暂停并向用户确认（遵循外部 Provider Gate 政策，禁自行降级/mock），应急案（structured-output "retrieval plan" 伪工具循环，保按需语义）单独成 ADR；`FixedPlanRetrievalStrategy` 保证无论如何可用性不回归 |
| R2 | `deepagents` 内置工具排除不彻底 | write 工具面漏进 chat 路径，违反 ADR-003/006 | §5 kill criterion + 编译图工具清单反向证明；P3/P5 增加 rg 静态门：生产路径出现 `write_todos|write_file|edit_file|ls_files` 工具名即 fail |
| R3 | status-lock 在 agent loop 下被侵蚀（模型不交 signals、或试图在文本里夹带 status） | 回复无锁定 status，违反 ADR-005 | 最终允许轮 `tool_choice` 强制 `persona.reply_signals.emit`；`personaChatFinalOutputSchema` 加 `replyStatus` 必须 parse 失败的反向测试；递归耗尽仍无 signals → 走确定性 fallback，永不产出无 status 回复；DB 层 `requireReplyStatusToolCall` 原样保留为最后防线 |
| R4 | fallback 静默成为主路径（测试全绿但生产从未跑过 agentic 路径） | 迁移名存实亡 | 每条运行时层验收必须捕获真实 trace id 并断言 `strategy='langchain'` 且 `fallbackReason=null`；trace 持久化增加 `strategy`/`fallbackReason` 字段；P5 Trace UI 展示 fallback 率 |
| R5 | zod v4 / TS ^6 strict / ESM 互操作破裂（tool schema 推断、`exactOptionalPropertyTypes` 下类型错误） | 编译不过或运行时 schema 失配 | P1 Spike D 在仓库 tsconfig 严格度下编译矩阵；精确版本 pin（初期关闭自动升级）；`tool()` schema 推断失败时改用显式输入类型包装 |

次级风险：多轮循环延迟（缓解：轮次上限入 registry 配置、per-round 超时预算、
trace 记录延迟并在运行时证据断言阈值）；trace 事件缓冲与事务的时序（缓解见 §4
Trace 桥接行）。

## 7. 明确非目标

- 不引入 LangGraph checkpointer（`PostgresSaver` 等）作为任何持久状态；不接入
  LangSmith。
- 不改变 chat API 面向 web 的合同与 UI 交互形态（Trace UI 只增只读字段）。
- 普通聊天仍不写长期记忆；无跨 session / 跨 workspace 历史读取（P0）。
- 不替换 Postgres 产品真值、不放松 registry/contracts 的 repository-controlled
  边界。

## 8. 相关文档

- 五阶段开发计划：`./langchain-deepagent-migration-plan.md`
- 被推翻的 D1 所在：`docs/core/implementation/slices/chat_deepagent_calibration_v1.md` §4
- 目标标准：`docs/persona_memory_v10/architecture/techstack/04-deepagent-toolcall-runtime.md`
- 注册表治理：`docs/persona_memory_v10/architecture/techstack/08-prompt-tool-surface-registry.md`
- 验收方法论：`docs/audit/claude/验收标准提示词指导/20260702_2227.md` §3
- ADR-003 / ADR-005 / ADR-006：`docs/persona_memory_v10/adr/`
