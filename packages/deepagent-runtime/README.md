# packages/deepagent-runtime

Status: Task 42 Persona Chat response worker orchestration.

## Code Files

- `src/index.ts`: Persona Chat profile read tool binding helpers, registered surface validation, input parsing, read-tool dispatch, reply-status policy assessment, final reply input gating, status-free final output parsing, and `PersonaChatOrchestrator` for queued reply generation.
- `src/persona-chat-orchestrator.test.ts`: runtime tests for profile retrieval, status locking, provider input, idempotent already-completed handling, insufficient-profile branching, and clarification branching.
- `src/profile-read-tools.test.ts`: runtime tests for registered read-only surfaces, contract parser dispatch, and invalid input rejection.
- `src/reply-status-enforcement.test.ts`: runtime tests for answered, clarification, insufficient-profile, status-before-final, and no model-authored status gates.

## Implemented Business Logic

- `createPersonaChatProfileReadTools` wraps a Postgres-backed reader with registered `profile.read.*` tool surfaces for Persona Chat.
- Profile read bindings validate inputs through contracts-owned schemas and parse every output as `ProfileReadToolOutput`.
- Runtime binding rejects unregistered or non-read surfaces and verifies ordinary Persona Chat can call the tools with `dbWritePermission = none`.
- `assessPersonaReplyStatus` implements the policy-owned `assess_persona_reply_status` tool branch for answered, clarification, and insufficient-profile outcomes.
- `buildPersonaReplyGenerateInput` refuses to assemble final reply provider input unless it receives a prior status tool result.
- `parsePersonaChatFinalOutput` parses final provider output through the status-free `PersonaChatFinalOutput` schema so model-authored `replyStatus` is rejected.
- `PersonaChatOrchestrator.generateReply()` loads persisted session/message state, skips already-completed user messages, retrieves target ProfileBlock strings, locks `ReplyStatusDecision`, calls an injected final reply provider, and persists the persona reply/tool-call/trace bundle through an injected repository.
- The orchestrator uses deterministic P0 retrieval for target `role_profile`, `dialogue_style`, `decision_action`, and simple topic hints while keeping profile read outputs as string ProfileBlocks.
- Final reply validation rejects schema-invalid output and simple real-person impersonation claims before persistence.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/provider-surface`.
- Target boundary: toolcall orchestration only; product truth remains in Postgres-backed repositories and provider transport remains injected from worker runtime.

## Consumers

- Current consumers: root `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: `apps/worker` injects repositories and provider boundaries into `PersonaChatOrchestrator` for `chat-response` jobs.
- Future consumers: Trace Console chat detail UI and explicit chat transcript import workflows.
