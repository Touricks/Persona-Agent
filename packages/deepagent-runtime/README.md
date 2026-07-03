# packages/deepagent-runtime

Status: Chat module Phase 3 LangChain runtime behind fixed default.

## Code Files

- `src/index.ts`: public re-export entrypoint for fixed and LangChain Persona Chat runtime modules.
- `src/orchestrator.ts`: Persona Chat profile/history read tool binding helpers, registered surface validation, input parsing, read-tool dispatch, fixed/LangChain strategy selection, reply-status policy assessment, final reply input gating, status-free final output parsing, and `PersonaChatOrchestrator` for queued reply generation.
- `src/langchain/agent.ts`: bounded LangChain retrieval loop using provider function-call tool schemas, final-round signal forcing, unknown-tool rejection, one retry for tool input rejection, max-round stop metadata, and trace-buffer output.
- `src/langchain/model.ts`: custom Ark Responses chat model adapter with process-level function-calling probe, raw `/responses` request conversion, function-call parsing into LangChain AIMessage tool calls, and provider capability error mapping.
- `src/langchain/tools.ts`: registry-derived six-tool allowlist wrappers for workspace roles, role block, relationship block, topic block, chat history block, and reply-signal emission.
- `src/langchain/trace-bridge.ts`: in-memory tool-call trace buffer and agent-run metadata helpers for strategy, rounds, stop reason, and fallback reason.
- `src/__fixtures__/persona-chat-signal-fixtures.ts`: synthetic Chinese and mixed-language Persona Chat signal fixtures for ambiguity, counterpart, topic, missing-domain, and mixed-language eval coverage, plus ten topicHint sampling fixtures for the provider-gated semantic review script.
- `src/fixed-plan-parity.test.ts`: characterization tests pinning the fixed retrieval strategy's exact ordered tool plan, status decision, and final provider input; guards the production circuit-breaker path against drift (added after the P3 retroactive parity verification).
- `src/langchain-agent.test.ts`: runtime tests for model-selected read + signal path, workflow-control tool rejection, and max-round termination.
- `src/persona-chat-orchestrator.test.ts`: runtime tests for profile retrieval, status locking, provider input with default history blocks, idempotent already-completed handling, insufficient-profile branching, and clarification branching.
- `src/profile-read-tools.test.ts`: runtime tests for registered read-only surfaces, contract parser dispatch, and invalid input rejection.
- `src/reply-status-enforcement.test.ts`: runtime tests for answered, clarification, insufficient-profile, all eight signal-to-reason-code mappings, status-before-final with default history blocks, and no model-authored status gates.

## Implemented Business Logic

- `createPersonaChatProfileReadTools` wraps a Postgres-backed reader with registered `profile.read.*` and `persona.chat_history.read.v1` tool surfaces for Persona Chat.
- Profile read bindings validate inputs through contracts-owned schemas and parse every output as `ProfileReadToolOutput`.
- Runtime binding rejects unregistered or non-read surfaces and verifies ordinary Persona Chat can call the tools with `dbWritePermission = none`.
- `assessPersonaReplyStatus` implements the policy-owned `assess_persona_reply_status` tool branch for answered, clarification, and insufficient-profile outcomes and labels fixed-runtime decisions with `signalSource = "regex_fallback"`.
- LangChain retrieval labels policy decisions with `signalSource = "model"` when signals came through `persona.reply_signals.emit.v1`; fixed retrieval keeps `regex_fallback`.
- `buildPersonaReplyGenerateInput` refuses to assemble final reply provider input unless it receives a prior status tool result.
- `parsePersonaChatFinalOutput` parses final provider output through the status-free `PersonaChatFinalOutput` schema so model-authored `replyStatus` is rejected.
- `PersonaChatOrchestrator.generateReply()` loads persisted session/message state, skips already-completed user messages, selects fixed or LangChain retrieval, locks `ReplyStatusDecision`, calls an injected final reply provider, and persists the persona reply/tool-call/trace bundle through an injected repository.
- The orchestrator uses deterministic P0 retrieval for target `role_profile`, `dialogue_style`, `decision_action`, and simple topic hints while keeping profile read outputs as string ProfileBlocks.
- The LangChain strategy is hidden behind `runtime: "langchain"`; default construction remains fixed, and capability/tool-loop failures fall back to fixed retrieval with a persisted fallback reason.
- LangChain tool wrappers are built from `deepagent.persona_chat_orchestrator.v1.toolAllowlist` and use registry-owned tool descriptions; workflow-control or unknown model tool calls are rejected into trace rows instead of executed.
- LangChain retrieval prompt text is loaded from `prompt.persona.chat_agent.system.v1`; code adds only runtime context fields such as workspace, session, target role, recent messages, and the current user message.
- Model-authored signals map deterministically to all eight reply-status reason codes while the fixed path keeps English regex fallback helpers.
- Tool-call trace rows are buffered in memory and only handed to the repository for the existing single transaction.
- Final reply validation rejects schema-invalid output and simple real-person impersonation claims before persistence.

## Dependencies

- Runtime: `@langchain/core`, `@langchain/langgraph`, `@persona-memory/contracts`, `@persona-memory/provider-surface`.
- Target boundary: toolcall orchestration only; product truth remains in Postgres-backed repositories and provider transport remains injected from worker runtime.

## Consumers

- Current consumers: root `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: `apps/worker` injects repositories and provider boundaries into `PersonaChatOrchestrator` for `chat-response` jobs.
- Future consumers: Trace Console chat detail UI and explicit chat transcript import workflows.
