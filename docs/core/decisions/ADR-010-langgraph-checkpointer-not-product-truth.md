# ADR-010: LangGraph Checkpointer Not Product Truth

Status: accepted 2026-07-02

## Decision

Persona Chat LangChain runtime 不使用 LangGraph checkpointer 作为产品真值。默认
`checkpointMode` 为 `trace_only`；禁止 `PostgresSaver`；禁止 LangSmith tracing 进入生产
链路，worker preflight 必须断言 `LANGCHAIN_TRACING_V2` 未设置。

如果某个 LangGraph/prebuilt API 在实现上强制要求 checkpointer，只允许 invocation 级
临时内存 checkpointer，用完即弃，不参与恢复、幂等、消息历史或产品 trace。

## Rationale

PersonaMemory 的 durable truth 已由 Postgres、outbox、BullMQ 与幂等 repository 写入
承担。把 LangGraph checkpoint 作为另一个持久真值会破坏 ADR-006 的边界，并增加恢复
语义冲突。

## Consequences

- LangChain callback 事件只能先进入内存缓冲；随
  `recordPersonaChatReplyForUserMessage` 单事务写入现有 trace 表。
- 普通 Persona Chat 除 trace 外仍零 DB 写。
- 失败恢复、幂等重放、`already_completed` 判断仍由现有 repository/outbox 链路负责。
- P3/P5 验收必须包含 `LANGCHAIN_TRACING_V2` 未设证据。
