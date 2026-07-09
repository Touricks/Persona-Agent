# Feature Specification: Persona Chat Response Worker Orchestrator

**Feature Branch**: `031-chat-response-worker-orchestrator`

**Created**: 2026-07-01

**Status**: Draft

**Input**: User description: "Implement Phase 2 only: chat-response worker and PersonaChatOrchestrator."

## User Scenarios & Testing

### User Story 1 - Queued Chat Message Receives One Persona Reply (Priority: P1)

A user sends a Persona Chat message in an active session. The queued `chat-response` job loads durable session/message state, retrieves target profile context through registered read tools, locks reply status, calls the final reply provider, and persists exactly one `persona_agent` reply with trace/tool-call evidence.

**Why this priority**: This is the minimal production runtime chain that turns the Phase 1 message API from a pending skeleton into a working chat experience.

**Independent Test**: Enqueue or send one user message for a session with an active target profile, run the `chat-response` worker, then verify there is one user message, one persona reply, one chat trace, and ordered tool calls for profile retrieval, reply-status assessment, and final provider generation.

**Acceptance Scenarios**:

1. **Given** an active Persona Chat session with a target role and active/default commit, **When** a `generate_persona_chat_reply` job is processed, **Then** one `persona_agent` message is saved and the message response status becomes `completed`.
2. **Given** the same queued job is delivered twice, **When** the worker processes both deliveries, **Then** only one `persona_agent` reply and one trace are created for the user message.
3. **Given** the final provider returns schema-invalid output, **When** the worker parses it, **Then** the job is classified as `final_validation` and no PersonaDocument, PersonaHead, or profile build rows are changed.

---

### User Story 2 - Status Policy Is Locked Before Final Generation (Priority: P2)

A developer or auditor can prove the runtime called profile read tools and `assess_persona_reply_status` before the final reply provider. The final model receives the locked status but cannot write or overwrite `replyStatus`.

**Why this priority**: Persona Chat must keep status policy backend-owned and avoid model-authored routing decisions.

**Independent Test**: Run orchestrator tests with sufficient, ambiguous, and missing-profile contexts; assert the status tool runs after retrieval, final input cannot be built without it, final output schema rejects `replyStatus`, and saved reply status equals the tool-produced status.

**Acceptance Scenarios**:

1. **Given** ambiguous role/counterpart/topic signals, **When** the orchestrator assesses status, **Then** it persists `needs_clarification` and final reply asks a clarification question.
2. **Given** missing required profile blocks, **When** the orchestrator assesses status, **Then** it persists `insufficient_profile` and final reply does not hallucinate profile facts.
3. **Given** retrieved profile blocks are sufficient, **When** the orchestrator assesses status, **Then** it persists `answered` and final reply is generated from those blocks.

---

### User Story 3 - Worker Runtime Starts and Classifies Failures (Priority: P3)

An operator starts the local worker process and the `chat-response` queue is active alongside existing queues. Worker runs are recorded and retryable provider/dependency failures are distinguishable from final validation/invariant failures.

**Why this priority**: The runtime must advance queued chat jobs without manual scripts and expose durable worker evidence for diagnosis.

**Independent Test**: Start the dev worker factory in tests with injected boundaries; assert the `chat-response` queue worker is registered, worker_runs are recorded, provider transient errors are retryable, and final invariant errors are final.

**Acceptance Scenarios**:

1. **Given** the dev worker starts, **When** queues are initialized, **Then** `chat-response` is started with the `generate_persona_chat_reply` handler.
2. **Given** provider transport fails transiently, **When** the handler catches the error, **Then** the failure classification is `retryable_provider`.
3. **Given** the session or user message is missing or belongs to another workspace, **When** the handler validates the durable state, **Then** the failure classification is `final_validation`.

### Edge Cases

- Duplicate queue delivery must be idempotent by `chat:{sessionId}:{userMessageId}`.
- The user message may already have a completed persona reply from a prior successful worker run.
- The target role may no longer have an active/default commit.
- Profile read tools may return no usable blocks.
- The final provider may return invalid JSON or JSON that violates the final output schema.
- Ordinary chat must not mutate PersonaDocument, PersonaHead, persona_profile_blocks, profile_build_runs, source documents, or source lifecycle state.

## Requirements

### Functional Requirements

- **FR-001**: The dev worker runtime MUST start a `chat-response` queue worker for `generate_persona_chat_reply` tasks.
- **FR-002**: The chat-response handler MUST parse every payload through queue/contracts and accept only `{ workspaceId, sessionId, userMessageId }` for the chat reply task.
- **FR-003**: The handler MUST call a service/orchestrator boundary and MUST NOT use raw SQL inside the handler.
- **FR-004**: `PersonaChatOrchestrator.generateReply()` MUST load session and user message from durable state, resolve the target role and active/default commit, retrieve profile context via registered profile read tools, call `assess_persona_reply_status`, call `persona.reply.generate.v1`, parse final output, and persist the reply plus trace/tool-call rows.
- **FR-005**: The final reply provider output MUST contain only `messageText` and optional `optionalActionHint`; it MUST NOT contain `replyStatus` or backend ids.
- **FR-006**: Tool results persisted for chat trace MUST summarize ProfileBlock strings and MUST NOT expose raw DB rows, full PersonaDocument JSON, secrets, or raw source text.
- **FR-007**: The orchestrator MUST persist `persona_chat_tool_calls` for profile read, reply-status, and final provider steps.
- **FR-008**: The orchestrator MUST persist `persona_chat_traces` with session id, user message id, target role ids, used commit ids, used profile block ids, tool call ids, reply status, model ref, prompt version, policy version, and final status/error summary.
- **FR-009**: Duplicate delivery MUST NOT create duplicate persona_agent messages, tool-call traces, or chat traces for the same user message.
- **FR-010**: Provider transient errors MUST be classified as `retryable_provider`; dependency failures as `retryable_dependency`; malformed durable input or final schema failures as `final_validation`; invariant/policy violations as `final_invariant`.
- **FR-011**: Ordinary Persona Chat MUST NOT update PersonaDocument, PersonaHead, persona_profile_blocks, profile_build_runs, source documents, or source lifecycle state.
- **FR-012**: Tests MAY use injected fake provider boundaries; production runtime MUST NOT use hardcoded static JSON, mock services, or in-memory product truth.

### Key Entities

- **ChatResponseJob**: Queue payload identifying workspace, chat session, and user message.
- **PersonaChatOrchestrator**: Service that owns the durable generation chain and persistence boundary.
- **ProfileReadToolCall**: Registered read-only tool invocation returning a ProfileBlock string summary.
- **ReplyStatusDecision**: Backend-owned status from `assess_persona_reply_status`.
- **PersonaReplyProviderCall**: External Responses API call for `persona.reply.generate.v1`.
- **PersonaChatTrace**: Durable audit row tying user message, persona reply, tool calls, status, model/prompt/policy versions, and error summary.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A single queued user message produces exactly one persisted `persona_agent` reply after worker processing.
- **SC-002**: Re-processing the same job leaves exactly one persisted reply and one authoritative chat trace for that user message.
- **SC-003**: Trace/tool-call rows show profile retrieval before reply-status assessment and reply-status assessment before final provider generation.
- **SC-004**: Final provider schema validation rejects any model-authored `replyStatus`.
- **SC-005**: Ordinary chat generation creates zero PersonaVersionCommit rows and does not move PersonaHead.
- **SC-006**: `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass for the completed slice.

## Assumptions

- The Phase 1 message API already enqueues `chat-response` work using the deterministic idempotency key `chat:{sessionId}:{userMessageId}`.
- Existing `PersonaChatReadRepository` remains the source of ProfileBlock strings for chat tools.
- Existing provider env keys `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` are required for production provider-backed generation.
- Phase 3 will add Trace Console chat detail UI; this phase only ensures the durable trace rows exist.
- Phase 4 will add explicit chat transcript import; ordinary chat remains non-mutating.
