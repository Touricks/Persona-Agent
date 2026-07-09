# Persona Chat LangChain 迁移 · 总提示词

Status: Done（2026-07-03）
Scope: 驱动 `techstack/langchain-deepagent-migration-plan.md` 五阶段的逐阶段执行提示词
Usage: 一轮对话只执行一个 Phase；把对应 Phase 提示词块整体作为 /goal 输入
Depends On: `./techstack/langchain-deepagent-migration-plan.md`, `./techstack/langchain-deepagent-complexity-analysis.md`, `docs/persona_memory_v10/adr/ADR-008-langchain-standard-components-for-persona-chat.md`, `docs/audit/claude/验收标准提示词指导/20260702_2227.md`

## 0. 使用方式

1. 查看 §1 进度看板，确认当前应执行的 Phase 与其前置门槛是否满足。
2. 将该 Phase 的提示词块（§3–§7 中的 ```text 块```）整体投喂给 /goal；
   每个块已内嵌公共段要点，可独立使用，不需要拼接本文件其他部分。
3. Phase 完成后：回写 §1 进度看板（状态、验收报告路径、真实 trace id/截图路径）；
   验收报告存放于 `docs/persona_memory_v10/architecture/chat-module/report/`
   （命名 `p{N}-acceptance-{YYYYMMDD}.md`）。
4. 任何 Phase 中发现文档间矛盾：停下向用户提问，不自行裁决；发现本文件与
   migration plan 冲突时以 migration plan 为准并回报。

## 1. 进度看板

| Phase | 内容 | 状态 | 验收报告 | 关键证据 |
|---|---|---|---|---|
| P1 | 决策校准 + 依赖与 provider spike | completed | `docs/persona_memory_v10/architecture/chat-module/report/p1-acceptance-20260702.md` | Spike A function_call；ADR-009 custom Ark adapter；ADR-010 trace_only；ADR-011 createReactAgent |
| P2 | 合同 + registry + 历史工具 DB reader | completed | `docs/persona_memory_v10/architecture/chat-module/report/p2-acceptance-20260703.md` | Contracts/provider-surface checks；25-message HistoryBlock pagination；CHAT_HISTORY_SCOPE_VIOLATION；repo typecheck/test/lint |
| P3 | LangChain runtime 核心 | completed | `docs/persona_memory_v10/architecture/chat-module/report/p3-acceptance-20260703.md` | Real provider trace `chat_trace_d06e635f-87cd-4bb5-9238-423c841e538d`; strategy=langchain; fallbackReason=null; model-selected read + signals; repo typecheck/test/lint |
| P4 | 信号质量与中文 fixture | completed | `docs/persona_memory_v10/architecture/chat-module/report/p4-acceptance-20260703.md` | 中文歧义 `chat_trace_738fea83-4df7-4490-a578-71f7e167461d`；中文 topic `chat_trace_5f76e68f-5bc4-4a5b-a4e9-471779cf54d4`；counterpart `chat_trace_ff6a01d0-ad88-42ed-932f-0018e2d3a40c`；all strategy=langchain/fallbackReason=null/signalSource=model |
| P5 | 默认切换与集成收口 | completed | `docs/persona_memory_v10/architecture/chat-module/report/p5-acceptance-20260703.md` | Default-on topic trace `chat_trace_2da64ebc-8f74-41c0-ae23-1a07c82480ff`；ambiguity trace `chat_trace_81d37e8c-c962-400e-80bc-c251154e461c`；history trace `chat_trace_d78b5763-2402-44cc-969e-77217ea8f996`；fallback trace `chat_trace_3ad1031d-a8b8-43a8-95d8-9b8b8afd4af4`；screenshots under `apps/web/output/playwright/p5-chat-langchain-runtime/`；repo gates green |
| 评审修复 | 固定策略等价性 + 断言清单 + topicHint 抽查 | completed | P2/P3/P5 报告 Addendum + `report/p4-followup-topichint-sampling-20260703.md` | 追溯等价 4 分支全 equal；`fixed-plan-parity.test.ts` 钉死熔断路径；topicHint 抽查 9/10 贴切（10 条真实 trace） |

已完成的前置决策（不得在任何 Phase 重新讨论）：

- ADR-008（已落档）：采用 LangChain 标准组件，推翻 calibration slice D1；
- harness：spike 先验证 `deepagents`（空 builtins），kill criterion（内置工具
  无法完全排除 / 无可测量增益 / zod v4 或 TS strict 不兼容）任一触发即改用
  `createReactAgent`，判定落 ADR-011——用户已确认（2026-07-02）；
- 历史注入：混合式——最近 10 轮直注 reply 输入 + `get_chat_history_block`
  按需取更早（P0 仅限当前 session）；
- provider：开工前必须 preflight `TEXT_BASE_URL`/`TEXT_ENDPOINT_ID`/
  `TEXT_API_KEY`；端点不支持 function calling → 暂停向用户确认，禁止自行降级
  或 mock；
- 文档语言：中文为主，代码标识符/路径/命令/surface id 保持英文。

## 2. 全局公共段（每个 Phase 提示词已内嵌，此处为权威原文）

**全局硬边界**（违反任一条即该 Phase 失败，不接受"稍后修复"）：

- loop 工具白名单恰 6 个 = 5 只读（`profile.read.workspace_roles.v1` /
  `profile.read.role_block.v1` / `profile.read.relationship_block.v1` /
  `profile.read.topic_block.v1` / `persona.chat_history.read.v1`）+
  `persona.reply_signals.emit.v1` 策略工具；每次调用过 registry 校验 + zod
  输入解析并写 toolcall trace；
- `assess_persona_reply_status` 决策保持在策略代码；模型只提供
  ambiguitySignals / missingProfileSignals / topicHint 信号；
- `personaChatFinalOutputSchema` 不得加入 `replyStatus`；
- 普通聊天路径除 trace 外零 DB 写；DB 层 `requireReplyStatusToolCall` 不动；
- 不引入 checkpointer 作产品真值；禁 PostgresSaver / LangSmith
  （`LANGCHAIN_TRACING_V2` 必须未设）；
- callback 内零 DB 写：trace 事件先内存缓冲，随
  `recordPersonaChatReplyForUserMessage` 单事务落库；
- 不得为使测试通过而修改既有测试断言；确需改动的在报告中逐条说明理由。

**回归尾栏**（每 Phase 验收报告固定末节）：`pnpm typecheck`、`pnpm test`、
`pnpm lint`、`git diff --check`、`rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy"`
生产路径扫描（test-only 边界 mock 逐条解释）、涉及模块 README 更新、
Architecture 04 §11 gates 重跑。

**报告格式**：逐条"标准 → 命令 → 输出摘录/trace id/截图路径"；未满足项显式列
"未满足 + 原因"；明知不可自动判定的项诚实列为人工检查项；禁止综述式"全部通过"。

## 3. Phase 1 提示词 — 决策校准 + 依赖与 provider spike

```text
阅读 docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md（Phase 1 节）
与 techstack/langchain-deepagent-complexity-analysis.md（§4–§6），以及
docs/persona_memory_v10/adr/ADR-008-langchain-standard-components-for-persona-chat.md。
本次只实现 Phase 1（决策校准 + 依赖与 provider spike）。P2–P5 的内容一律不做；
发现文档间矛盾时停下来问我，不要自行裁决。

前置决策（已定，不得重新讨论）：
- ADR-008 已落档：采用 LangChain 标准组件；
- harness：spike 先验证 deepagents（空 builtins 配置）；kill criterion
 （内置工具无法完全排除 / 无可测量增益 / zod v4 或 TS ^6 strict 不兼容）
  任一触发即判 createReactAgent，判定写入 ADR-011。

开工前门槛（任一不满足即暂停求助，禁止用 mock 绕过）：
1. .env.local 的 TEXT_BASE_URL / TEXT_ENDPOINT_ID / TEXT_API_KEY 存在且真实可调通。

范围：
- scripts/spikes/langchain-chat/ 下的 Spike A（裸 fetch 带 tools 的端点
  function-calling preflight，必须含中文 prompt 用例）、Spike B（ChatOpenAI
  useResponsesApi + bindTools + withStructuredOutput 对 Ark 端点回环）、
  Spike C（deepagents vs createReactAgent 对练，deepagents 需 dump 编译图工具
  清单证明恰为注入假工具、零内置）、Spike D（zod ^4.4.3 / ESM / TS ^6 strict /
  Node 22–25 / 供应链的依赖 pin 矩阵）；
- ADR-009（provider 适配方案，由 Spike A/B 裁决）、ADR-010（checkpointer 非
  产品真值）、ADR-011（deepagents 采纳/否决）落
  docs/persona_memory_v10/adr/；复核 ADR-008 并补 spike 证据引用。

硬边界（违反任一条即失败）：
- 不改任何 packages/* 与 apps/* 生产源码、不改 contracts、不改 DB；
- spike 目录不入 pnpm test/lint 生产路径扫描，任何 apps/packages 不得 import 它；
- 端点完全不支持 function calling → 硬门：暂停向我确认，禁止自行切换降级方案
  或 mock；应急案（structured-output 伪工具循环）只写 ADR，不实现。

验收标准见 migration plan Phase 1 验收节，逐条给证据；运行时证据必须断言
"返回 function-call output item"（不接受纯文本回复冒充）。完成后按
"标准 → 命令 → 输出摘录/trace id/截图路径"提交证据清单，未满足项显式写
"未满足 + 原因"；ADR-009 必须含"未能验证项"小节。报告存
docs/persona_memory_v10/architecture/chat-module/report/p1-acceptance-{日期}.md，
并回写 goal-master-prompt.md §1 进度看板。
```

## 4. Phase 2 提示词 — 合同 + registry + 历史工具 DB reader

```text
阅读 docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md（§0 全局架构立场 + Phase 2 节）。
本次只实现 Phase 2（contracts + provider-surface + 历史工具 DB reader，纯增量）。
P3–P5 的内容一律不做，不引入任何 langchain 依赖；发现文档间矛盾时停下来问我。

前置决策（已定，不得重新讨论）：
- 历史块复用 {profileBlock: string} 字符串块约定（[HistoryBlock] + 注入 blockId），
  共享格式化器；
- 混合历史：recentHistoryTurnsInjected=10 直注，更早走 get_chat_history_block，
  P0 仅限当前 session；
- signals 经 persona.reply_signals.emit.v1 必调工具交付（trace_only）。

开工前门槛（任一不满足即暂停求助）：
1. P1 验收报告存在且 ADR-009~011 已落档；
2. 当前分支 pnpm typecheck / test / lint 全绿。

范围：
- packages/contracts/src/chat.ts：getChatHistoryBlockInputSchema（workspaceId、
  sessionId、beforeMessageId?、limit<=50）、personaReplySignalsSchema（有界）、
  replyStatusDecisionSchema 加 signalSource: 'model'|'regex_fallback'、
  personaReplyGenerateInputSchema v2 加 historyBlocks（有界）；
- packages/provider-surface：persona.chat_history.read.v1（read_tool、none、
  allowedCallers=["persona_chat"]）、persona.reply_signals.emit.v1（policy_tool、
  trace_only）、prompt.persona.chat_agent.system.v1 与
  prompt.persona.reply.generate.v2 的 id/schema 注册、
  deepagent.persona_chat_orchestrator.v1 改写为被消费形状
  {maxToolRounds, toolAllowlist, checkpointMode:'trace_only', runtime,
  recentHistoryTurnsInjected:10}；
- packages/db：PersonaChatReadRepository.getChatHistoryBlock（session 内、
  newest-first 游标分页、排除触发消息与直注窗口、确定性格式化）；
  需要时补 (session_id, created_at) 索引迁移，不加新表。

硬边界（违反任一条即失败）：
- personaChatFinalOutputSchema 不得改动（用反向 parse 测试证明，非口头确认）；
- 跨 session/workspace 请求 → typed error，绝不返回空结果冒充无数据；
- 全部新 surface 遵守 registry 一 tool 一 active 条目 gate；
- 本阶段不接线 orchestrator/worker，不装 langchain 依赖。

验收标准见 migration plan Phase 2 验收节（含：final schema 反向测试、chat caller
可见 read_tool surface 恰为 5 元素集合断言、workflow_control 对 persona_chat
不可达的表驱动反向断言、真 Postgres 25 消息窗口/分页/越界测试）。逐条给证据，
回归尾栏全套；报告存 report/p2-acceptance-{日期}.md 并回写进度看板。
```

## 5. Phase 3 提示词 — LangChain runtime 核心（风险中心）

```text
阅读 docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md（§0 + Phase 3 节）
与 docs/persona_memory_v10/adr/ADR-009~011。
本次只实现 Phase 3（LangChain runtime 核心，躲在运行时开关后，默认仍 fixed）。
P4/P5 的内容一律不做；发现文档间矛盾时停下来问我，不要自行裁决。

前置决策（已定，不得重新讨论）：
- harness 与模型适配按 ADR-011 / ADR-009 的判定执行，不重开选型讨论；
- 无 checkpointer 作产品真值（ADR-010）；禁并行工具调用（顺序执行保 trace
  顺序确定性）；工具执行错误回喂一轮，再错转 fallback。

开工前门槛（任一不满足即暂停求助，禁止用 mock 绕过）：
1. TEXT_BASE_URL / TEXT_ENDPOINT_ID / TEXT_API_KEY 存在且真实可调通；
2. P2 的合同与工具面已在当前分支且 pnpm test 通过；
3. P1 spike 证据确认端点支持 function calling。

范围（packages/deepagent-runtime 拆分单文件）：
- src/orchestrator.ts：策略选择 LangChainRetrievalStrategy |
  FixedPlanRetrievalStrategy；固定策略提取前先落 snapshot 等价测试；
- src/langchain/model.ts（按 ADR-009 + 进程级 function-calling 能力探针）、
  src/langchain/tools.ts（6 工具包装，从 registry toolAllowlist 构造，每个包装
  = surface 校验 → zod parse → reader → zod parse → trace 缓冲）、
  src/langchain/agent.ts（有界循环、未知工具名 → trace rejected、最终允许轮
  tool_choice 强制 persona.reply_signals.emit）、
  src/langchain/trace-bridge.ts（callback → 内存缓冲 → 现有 tool_calls 行形状）；
- fallback 触发穷举：探针失败 / tool-use HTTP 错误 / 递归耗尽无 signals /
  工具参数 zod 失败重试一次后，写 trace fallbackReason；
- apps/worker/dev-worker.ts 读 env 选策略（默认 fixed）+ LANGCHAIN_TRACING_V2
  未设断言；persona_chat_traces 增列迁移
  （strategy/fallbackReason/rounds/stopReason）。

硬边界（违反任一条即失败，见总提示词 §2 全局硬边界全文）：
- 白名单恰 6 工具；callback 内零 DB 写；status 三重强制不动；final schema
  不加 replyStatus；默认运行时保持 fixed；不修改既有测试断言。

验收标准见 migration plan Phase 3 验收节，重点逐条给证据：
- 反向测试：伪造模型响应请求 merge_profile_patch → 拒绝 + trace
  status='rejected' + persona_profile_blocks 行数前后不变；
- 永不停手 fake model → maxRounds 停止且强制进入 signals/status 评估；
- toolCalls 数组下标顺序断言（status 工具下标 < generate 下标）；
- 幂等重放 already_completed；fallback 演练含 fallbackReason；
- 运行时层：PERSONA_CHAT_RUNTIME=langchain 真 provider 下捕获
  strategy='langchain' 且 fallbackReason=null 的真实 trace id（防降级路径
  静默成为主路径）。
回归尾栏全套；报告存 report/p3-acceptance-{日期}.md 并回写进度看板。
```

## 6. Phase 4 提示词 — 信号质量与中文 fixture

```text
阅读 docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md（Phase 4 节）。
本次只实现 Phase 4（模型署名 signals、relationship/topic 接通、中文 fixture）。
P5 的内容一律不做；发现文档间矛盾时停下来问我。

前置决策（已定，不得重新讨论）：
- signals 沿用 P3 的最终轮强制工具调用机制，本阶段只调 prompt 与工具 description；
- 英文 regex 助手（inferTopicHint/detectAmbiguitySignals）降级为 fixed 路径
  专用 fallback，langchain 路径不得引用。

开工前门槛（任一不满足即暂停求助）：
1. P3 验收报告存在，且含 strategy='langchain' 的真实运行时 trace id；
2. TEXT_* provider preflight 可调通。

范围：
- prompt.persona.chat_agent.system.v1 内容（双语、工具选择指引、signal 评分
  规则、合成中文 few-shot；禁真实私聊语料入 prompt 工件）；
- 工具 description 入 registry surface 元数据；
- 中文 fixture 包（歧义「那件事你怎么看？」/ 点名已注册 counterpart 显示名的
  近确定性 fixture / 中文 topic / 缺档 / 混合语言）；
- assessReplyStatusDecision 消费 personaReplySignals（signals → 8 reason code
  映射保持确定性 TS，决策表全覆盖单测）；
- scripts/eval/persona-chat-signal-eval.ts（provider-gated，不入 CI 单测通道）。

硬边界（违反任一条即失败）：
- status 决策逻辑保持策略代码，signals 只作输入；final schema 不动；
- prompt/description 全部经 registry，生产不得出现库外 prompt 字面量；
- import-graph 断言：langchain 路径零引用英文 regex 助手。

验收标准见 migration plan Phase 4 验收节，运行时层中文三件套逐条给 trace id：
① 中文歧义 → needs_clarification 且回复恰含一个澄清问句（贴切度列人工抽查）；
② 中文 topic → 模型自主调 search_topic_profile_block 且 blockId 入
usedProfileBlockIds；③ counterpart fixture → relationship blockId 入账；
三条全部断言 strategy='langchain'、fallbackReason=null、signalSource='model'。
回归尾栏全套；报告存 report/p4-acceptance-{日期}.md 并回写进度看板。
```

## 7. Phase 5 提示词 — 默认切换与集成收口

```text
阅读 docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md（Phase 5 节）
与 CLAUDE.md 的 Browser Testing / Postman API Testing 政策。
本次只实现 Phase 5（默认切换、Trace UI、Postman、Playwright、全门收口）。
发现文档间矛盾时停下来问我。

前置决策（已定，不得重新讨论）：
- PERSONA_CHAT_RUNTIME env 覆盖永久保留为运维 kill switch，不删 fixed 路径；
- Trace UI 只读，不新增聊天输入框之外的自由文本输入。

开工前门槛（任一不满足即暂停求助，禁止用 mock 绕过）：
1. P4 验收报告存在且中文三件套运行时证据齐备；
2. TEXT_* provider preflight 可调通；
3. 服务可完整重启（DB/Redis/API/worker/web）。

范围：
- apps/worker：默认 PERSONA_CHAT_RUNTIME=langchain；preflight 扩展含
  function-calling 能力探针；agent 错误 → BullMQ retryable/failed_final
  映射表审计（递归耗尽且 fallback 也失败 → failed_final，绝不挂起）；
- Trace UI：渲染 strategy/rounds/stopReason/fallbackReason 与逐调用顺序 +
  fallback 率（只读）；
- Postman：复制 docs/logs/postman/root.json 到
  docs/logs/postman/version/{YYYYMMDDHHmm}-chat-langchain-runtime.json，
  含 happy path / 澄清 envelope / 缺档 envelope / history 工具可见 trace 读取
  与中文场景；变量通用、零密钥；不得直接编辑 root.json；
- Playwright 三轮（服务重启后）：中文 topic → 歧义追问恰一问句 → 长会话引用
  直注窗口外历史断言 get_chat_history_block 触发；弱断言（结构+非空），
  上下文体现度列人工抽查。

硬边界（违反任一条即失败）：
- 最终链路 rg mock/stub/fake 零命中（apps/worker、deepagent-runtime 非测试路径）；
- Trace UI 零写路径；不动 root.json；
- 运行时证据必须在默认配置（无 env 覆盖）下产生，证明 default-on；
- 整个 Playwright 运行前后 persona_profile_blocks 行数不变；
- 跨 session 历史探测 → typed error（负空间验收）。

验收标准见 migration plan Phase 5 验收节，另附可用性不回归证据（故意使探针
失败 → 回复仍经 fixed fallback 交付，trace 含 fallbackReason，与主路径证据
成对入报告）。回归尾栏全套 + Architecture 04 §11 gates 重跑；报告存
report/p5-acceptance-{日期}.md，回写进度看板并将本文件 Status 更新为 Done。
```
