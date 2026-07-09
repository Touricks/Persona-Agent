# ADR-008: Persona Chat 采用 LangChain + DeepAgents 标准组件

Status: accepted 2026-07-02

## Decision

Persona Chat 的按需 toolcall runtime 采用 LangChain 标准组件（`langchain` 1.x、
`@langchain/core`、`@langchain/langgraph`、`@langchain/openai`）实现，推翻
`docs/core/implementation/slices/chat_deepagent_calibration_v1.md` D1 的
"不引入 LangChain、扩展自研 orchestrator"建议。

harness 取向：优先验证 `deepagents` npm 包（空 builtins 配置）；预先写死的 kill
criterion（内置工具无法完全排除 / 无可测量增益 / zod v4 或 TS strict 不兼容）
任一被 P1 spike 证据触发，则改用 `@langchain/langgraph` `createReactAgent`。
判定记录落 ADR-011。

技术栈分析与五阶段计划见
`docs/archive/chat-module/techstack/`。

## P1 Spike 复核（2026-07-02）

- ADR-009：Ark `/responses` endpoint 支持 raw function calling；但
  `@langchain/openai` `ChatOpenAI.withStructuredOutput` 对当前 Ark response shape 解析失败，
  P3 采用 custom Ark Responses chat model adapter。
- ADR-010：LangGraph checkpointer 不作产品真值，`checkpointMode` 固定为
  `trace_only`；禁 `PostgresSaver` 与 LangSmith tracing。
- ADR-011：`deepagents@1.10.5` 因 published built-in filesystem/task tool names 触发
  kill criterion，生产 harness 改用 `@langchain/langgraph` `createReactAgent`。

## 本决策随附的文档修改（2026-07-02 直接修改）

- 架构技术栈文档重组：原 `docs/persona_memory_v10/architecture/` 下的编号文档
  00–14 移入 `docs/core/architecture/techstack/` 子目录；docs/core
  等现行文档中的引用路径已同步改写（`docs/logs/task_summary/`、`specs/`、
  `docs/audit/` 等历史记录保留旧路径不改）；
- chat 模块技术栈文件置于
  `docs/archive/chat-module/techstack/`
  （`langchain-deepagent-complexity-analysis.md`、
  `langchain-deepagent-migration-plan.md`）；
- `docs/core/architecture/techstack/04-deepagent-toolcall-runtime.md` §2
  外部框架边界措辞更新，指向本 ADR；
- `docs/core/implementation/slices/chat_deepagent_calibration_v1.md` D1 标记为
  superseded by ADR-008；其 Slice A–E 功能目标由五阶段计划承接（计划 §7 对照表）；
- `docs/core/decisions/README.md` 综合表补 ADR-008 行。

## Consequences

- ADR-003（仅会话来源更新记忆）、ADR-005（status 必须先于最终回复的 toolcall）、
  ADR-006（DeepAgent 只做编排、不是产品真值）全部不变，并成为 LangChain 层的
  硬边界：工具白名单恰 6 个（5 只读 + 1 signals 策略工具）、status 决策保持
  策略代码、`personaChatFinalOutput` 永不含 `replyStatus`、普通聊天除 trace 外
  零 DB 写。
- LangChain/LangGraph 任何状态（checkpointer、LangSmith）不作产品真值；Postgres
  与 repository-controlled registry/contracts 边界不变。
- 现固定检索计划重构为 `FixedPlanRetrievalStrategy` 永久保留为熔断路径，
  `PERSONA_CHAT_RUNTIME=fixed|langchain` 为运维 kill switch。
- ADR-009（provider 适配方案）、ADR-010（checkpointer 非产品真值细则）、
  ADR-011（deepagents 否决判定）已在计划 P1 spike 后落档。
