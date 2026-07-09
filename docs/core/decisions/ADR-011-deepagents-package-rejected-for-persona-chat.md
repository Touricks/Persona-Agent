# ADR-011: DeepAgents Package Rejected For Persona Chat

Status: accepted 2026-07-02

## Decision

Persona Chat P3+ harness 采用 `@langchain/langgraph` `createReactAgent`（或 LangChain 1.x
同构 `createAgent`），不采用 `deepagents` npm 包作为生产 runtime harness。

`deepagents` 可作为 P1 spike 依赖留在 spike 脚本证据中；`apps/*` 与 `packages/*`
生产路径不得 import `deepagents`。

## Evidence

- Spike C：
  `npx -y pnpm@9.15.4 exec tsx scripts/spikes/langchain-chat/spike-c-harness.ts`
  证明 `createReactAgent` 可用 `recursionLimit` 强制停止永不停手 fake model。
- Spike C 反向路径观察到非白名单 `write_file` 被 LangGraph tool node 作为
  `Tool "write_file" not found` 暴露。
- `deepagents@1.10.5` 的 published declarations 包含
  `ls` / `read_file` / `write_file` / `edit_file` / `glob` / `grep` / `execute` /
  `task` / `write_todos` 等 built-in tool names。该事实触发 ADR-008 预设 kill
  criterion：内置工具无法被证明完全排除。

## Rationale

当前 Persona Chat 目标只是 6 个受 registry 控制的短循环工具（5 read + 1 signals）。
`deepagents` 的 filesystem/task/subagent 能力与只读白名单、零 DB 写、不引入额外产品
真值的边界存在结构性张力，且没有提供足以抵消该风险的可测量增益。

## Consequences

- P3 的 `langchain/agent.ts` 以 `createReactAgent` 路径实现。
- P3/P5 增加生产路径静态门：`apps/*`、`packages/*` 中不得出现 `from "deepagents"` 或
  `write_todos|write_file|edit_file|read_file|execute` 作为 chat runtime 工具面。
- 原设计中 “DeepAgent” 产品名词继续表示 PersonaMemory 的编排目标形态，不等同于
  `deepagents` npm 包。
