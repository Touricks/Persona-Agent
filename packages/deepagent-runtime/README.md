# packages/deepagent-runtime

Status: Chat LangChain runtime (default) + B5 ProfileBuild agentic extraction runtime behind PROFILE_BUILD_RUNTIME=fixed default.

## Code Files

- `src/index.ts`: public re-export entrypoint for fixed and LangChain Persona Chat runtime modules.
- `src/orchestrator.ts`: Persona Chat profile/history read tool binding helpers, registered surface validation, input parsing, read-tool dispatch, fixed/LangChain strategy selection, reply-status policy assessment (with B2 consumption narrowing and empty-section observation), final reply input gating, status-free final output parsing, and `PersonaChatOrchestrator` for queued reply generation.
- `src/langchain/agent.ts`: bounded LangChain retrieval loop using provider function-call tool schemas, final-round signal forcing, unknown-tool rejection, one retry for tool input rejection, max-round stop metadata, and trace-buffer output.
- `src/langchain/model.ts`: custom Ark Responses chat model adapter over the shared `@persona-memory/ai/client` transport (`ArkResponsesClient`); this file keeps LangChain `BaseChatModel` integration, message-to-request conversion, function-call parsing into LangChain AIMessage tool calls, and provider capability error mapping, while raw `/responses` transport and the memoized function-calling probe moved into the client package.
- `src/langchain/tools.ts`: registry-derived seven-tool allowlist wrappers (ADR-017 v2) for workspace roles, the three unified `search_*_memory` tools, the history pair (`list_history_sessions`/`get_history_messages`, runtime-scoped by current-session exclusion and targetRoleId), and reply-signal emission.
- `src/langchain/shared.ts`: pure helpers (normalizeToolCalls, summarizeError, summarizeRejectedArgs, isRecord) shared by the chat retrieval loop and the ProfileBuild extraction loop.
- `src/langchain/trace-bridge.ts`: in-memory tool-call trace buffer and agent-run metadata helpers for strategy, rounds, stop reason, and fallback reason.
- `src/profile-build/types.ts`: B5 shared types — ProfileSectionAgentRunSummary (strategy/section/rounds/stopReason/fallbackReason), agent tool-call rows, worker-injected ProfileSectionDryRunVerifier interface, accumulated token usage, and the typed ProfileBuildCapabilityProbeError (per-section fixed fallback trigger) / ProfileBuildAgentProviderError (failed_provider mapping, carries partial tool rows + usage).
- `src/profile-build/trace-buffer.ts`: auto-seq in-memory trace buffer for the extraction loop (rows feed the append-only per-section toolcall key form in the worker).
- `src/profile-build/tools.ts`: registry-derived extraction loop tools from `deepagent.profile_extraction_agent.v1` toolAllowlist — dry-run verifier tool (echoed-section validation + injected deterministic verifier + rejection-reason histogram trace) and section-signal emit tool (shared `parseProfileSectionExtractionEmit` contract parse); surface gate requires profile_build_workflow caller, rejects workflow_control, allows policy/read runtimes only.
- `src/profile-build/agent.ts`: bounded per-section extraction loop — capability probe → typed probe error, byte-identical system prompt + payload-first/guidance-last user message (ADR-012 cache prefix), sequential tool execution, dry-run rejection feedback as ToolMessages ("repair per remediationHint, don't delete"), invalid-call cap (>2 → failed_validation), terminal round forces emit via tool_choice with the per-section output budget, per-round token usage accumulation.
- `src/profile-build/__fixtures__/profile-build-agent-fixtures.ts`: synthetic Chinese fixtures — five-domain observations, empty-evidence reason, and the wrong-pointer → corrected-pointer dry-run repair pair.
- `src/profile-build/profile-build-agent.test.ts`: loop tests — allowlist construction (zero write tools), dry-run→emit happy path, feedback repair closure, empty exit, max-round forced stop with terminal tool_choice, workflow-control rejection rows + cap, zod-rejection cap, capability/transport error typing, section echo mismatch, all five sections.
- `src/__fixtures__/persona-chat-signal-fixtures.ts`: synthetic Chinese and mixed-language Persona Chat signal fixtures for ambiguity, counterpart, topic, missing-domain, and mixed-language eval coverage, plus ten topicHint sampling fixtures for the provider-gated semantic review script.
- `src/fixed-plan-parity.test.ts`: characterization tests pinning the fixed retrieval strategy's exact ordered tool plan, status decision, and final provider input; guards the production circuit-breaker path against drift (added after the P3 retroactive parity verification).
- `src/langchain-agent.test.ts`: runtime tests for model-selected read + signal path, workflow-control tool rejection, and max-round termination.
- `src/persona-chat-orchestrator.test.ts`: runtime tests for profile retrieval, status locking, provider input with default history blocks, idempotent already-completed handling, insufficient-profile branching, and clarification branching.
- `src/profile-read-tools.test.ts`: runtime tests for registered read-only surfaces, contract parser dispatch, and invalid input rejection.
- `src/reply-status-enforcement.test.ts`: runtime tests for answered, clarification, insufficient-profile, all eight signal-to-reason-code mappings, status-before-final with default history blocks, and no model-authored status gates.
- `src/chat-consumption-narrowing.test.ts`: runtime tests for B2 narrowing over the v2 plan — empty search domains degrade to answered with a boundary note and recorded `emptySections`, a role_profile core miss locks insufficient_profile BEFORE the loop (Voice-Core direct-fetch failure), empty sections never enter missingProfileSignals, a non-core read failure degrades instead of refusing, and Chinese demonstrative-reference questions lock needs_clarification on the regex_fallback path (the langchain_zero_blocks fixed fallback was abolished by ADR-017 revision 2 — a zero-retrieval run is a legitimate voice-only answered state).

## Implemented Business Logic

- `createPersonaChatProfileReadTools` wraps a Postgres-backed reader with registered `profile.read.*` and `persona.chat_history.read.v1` tool surfaces for Persona Chat.
- Profile read bindings validate inputs through contracts-owned schemas and parse every output as `ProfileReadToolOutput`.
- Runtime binding rejects unregistered or non-read surfaces and verifies ordinary Persona Chat can call the tools with `dbWritePermission = none`.
- `assessPersonaReplyStatus` implements the policy-owned `assess_persona_reply_status` tool branch for answered, clarification, and insufficient-profile outcomes and labels fixed-runtime decisions with `signalSource = "regex_fallback"`. B2 narrowing reserves `insufficient_profile` for a missing/empty `role_profile` core section (or a policy block) or an entirely empty retrieval; other empty or missing domains degrade to `answered` with a `shortBoundaryNote` and the `emptySections` list. Empty role/topic sections (`PROFILE_SECTION_EMPTY`) are recorded as succeeded reads in `emptySections`, never as failed reads in `missingProfileSignals`; genuine read failures still populate `missingProfileSignals`.
- `detectAmbiguitySignals` (regex_fallback path only) covers English phrases and Chinese demonstrative-reference patterns, emitting canonical English signal strings so reason-code classification stays contract-stable; the LangChain path keeps model-authored signals unchanged.
- ADR-017 Voice-Core: the orchestrator deterministically fetches role_profile + dialogue_style before the loop and injects `personaIdentity` (identity card + session worldview card with optional 当前情绪基调 + memory index card, cap 30); identity block ids are recorded in `usedProfileBlockIds` (trace truthfulness) but never enter the status decision's `retrievedProfileBlockIds` (signal isolation). A zero-retrieval run now locks `answered/ok_profile_context` (voice-only 寒暄轮); the old langchain_zero_blocks fixed fallback is abolished, and only genuine run failures still reroute to the fixed plan.
- LangChain retrieval labels policy decisions with `signalSource = "model"` when signals came through `persona.reply_signals.emit.v1`; fixed retrieval keeps `regex_fallback`.
- `buildPersonaReplyGenerateInput` refuses to assemble final reply provider input unless it receives a prior status tool result.
- `parsePersonaChatFinalOutput` parses final provider output through the status-free `PersonaChatFinalOutput` schema so model-authored `replyStatus` is rejected.
- `PersonaChatOrchestrator.generateReply()` loads persisted session/message state, skips already-completed user messages, selects fixed or LangChain retrieval, locks `ReplyStatusDecision`, calls an injected final reply provider, and persists the persona reply/tool-call/trace bundle through an injected repository.
- The orchestrator uses deterministic P0 retrieval for target `role_profile`, `dialogue_style`, `decision_action`, and simple topic hints while keeping profile read outputs as string ProfileBlocks.
- The LangChain strategy is hidden behind `runtime: "langchain"`; default construction remains fixed, and capability/tool-loop failures fall back to fixed retrieval with a persisted fallback reason.
- LangChain tool wrappers are built from `deepagent.persona_chat_orchestrator.v2.toolAllowlist` and use registry-owned tool descriptions; workflow-control or unknown model tool calls are rejected into trace rows instead of executed.
- LangChain retrieval prompt text is loaded from `prompt.persona.chat_agent.system.v1`; code adds only runtime context fields such as workspace, session, target role, recent messages, and the current user message.
- Prompt resolution goes through `resolveActivePrompt` from `@persona-memory/ai`, honoring `AI_PROMPT_OVERRIDES`: `orchestrator.ts` `requirePersonaReplyPrompt` resolves the active `persona.reply.generate.v1` template and `langchain/agent.ts` `requireChatAgentPromptTemplate` resolves the active `persona.reply_signals.emit.v1` system prompt.
- Model-authored signals map deterministically to all eight reply-status reason codes while the fixed path keeps English regex fallback helpers.
- Tool-call trace rows are buffered in memory and only handed to the repository for the existing single transaction.
- Final reply validation rejects schema-invalid output and simple real-person impersonation claims before persistence.

## Dependencies

- Runtime: `@langchain/core`, `@langchain/langgraph`, `@persona-memory/ai` (registry plus `@persona-memory/ai/client` transport), `@persona-memory/contracts`.
- Target boundary: toolcall orchestration only; product truth remains in Postgres-backed repositories, the final reply provider remains injected from worker runtime, and LangChain model transport is the shared `@persona-memory/ai/client` `ArkResponsesClient`.

## Consumers

- Current consumers: root `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: `apps/worker` injects repositories and provider boundaries into `PersonaChatOrchestrator` for `chat-response` jobs.
- Future consumers: Trace Console chat detail UI and explicit chat transcript import workflows.
