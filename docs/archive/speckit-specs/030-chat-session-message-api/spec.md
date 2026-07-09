# Feature Specification: Persona Chat Session Detail And Message API Skeleton

**Feature Branch**: `030-chat-session-message-api`

**Created**: 2026-07-01

**Status**: Draft

**Input**: User description: "Implement Phase 1 only: Chat session detail page and message API skeleton from `docs/persona_memory_v10/prompts/07011800-chatmodule/s1.md`."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open A Durable Chat Session Page (Priority: P1)

After starting a Persona Chat session from an active target profile, the user can open `/workspaces/:workspaceId/chat/:sessionId` and see the session header, target role, default PersonaDocument commit, message list, empty state, and composer.

**Why this priority**: The current Chat page creates session metadata but leaves the user at a dead end with only `Open Trace`. A chat session needs a durable page before reply generation can be added.

**Independent Test**: Start or seed an active Persona Chat session, open `/workspaces/:workspaceId/chat/:sessionId`, and verify session metadata, empty message state, and composer render without showing a fake Persona Agent reply.

**Acceptance Scenarios**:

1. **Given** a workspace has an active target role and PersonaDocument, **When** the user starts a chat session, **Then** the result includes an `Open Chat` action pointing to `/workspaces/:workspaceId/chat/:sessionId`.
2. **Given** a newly created chat session has no messages, **When** the user opens the session page, **Then** the page shows a durable session header, target role, default commit, empty state, and message composer.
3. **Given** an invalid or cross-workspace session id, **When** the user opens the session page, **Then** the UI displays a typed API error state rather than synthesizing local session data.

---

### User Story 2 - Send A User Message And Queue Reply Generation (Priority: P1)

The user can send one chat message. The backend persists a `user` message and a durable `queue_outbox` intent for `chat-response / generate_persona_chat_reply`, while leaving actual Persona Agent generation to Phase 2.

**Why this priority**: Phase 2 needs a durable user-message and queue intent boundary. This phase must not fake the Persona Agent reply.

**Independent Test**: POST a message to the session messages route, verify the user message persists, verify a chat-response outbox row is created, and verify no `persona_agent` message, PersonaDocument commit, or PersonaHead movement is created.

**Acceptance Scenarios**:

1. **Given** an active chat session, **When** the user sends non-empty text, **Then** the API returns the persisted user message and `responseStatus=pending`.
2. **Given** a new user message was accepted, **When** the Product API transaction commits, **Then** the same transaction has a `queue_outbox` row for `generate_persona_chat_reply` with payload `{ workspaceId, sessionId, userMessageId }`.
3. **Given** Phase 2 worker is not implemented yet, **When** the user sends a message, **Then** the UI shows the user message and a pending reply state, but no fake `persona_agent` message.

### Edge Cases

- Sending an empty or whitespace-only message.
- Sending a message longer than the configured contract limit.
- Sending to a missing session.
- Sending to a session that belongs to another workspace.
- Sending to an archived, imported, deleted, or otherwise inactive session.
- Sending when the session target is not a target role.
- Sending when the session has no default commit and no active PersonaHead can be resolved.
- Refreshing the chat page after sending a message.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The start-session success UI MUST include `Open Chat` as the primary action and keep `Open Trace` as a secondary audit action.
- **FR-002**: The web app MUST add `/workspaces/:workspaceId/chat/:sessionId` and render session header, target role, default/active commit metadata, message list, empty state, composer, send button, and pending reply state.
- **FR-003**: Contracts MUST include session detail, message list, send-message request/response, and response-status DTOs using Zod runtime parsing.
- **FR-004**: `SendPersonaChatMessageRequest` MUST only accept `{ messageText: string }`; the client MUST NOT provide sender, reply status, commit id, toolcall ids, trace ids, or backend ids.
- **FR-005**: The Product API MUST expose workspace-scoped Persona Chat session list, session detail, message list, send-message, and response-status routes under `/api/workspaces/:workspaceId/persona-chat/sessions`.
- **FR-006**: The send-message route MUST validate workspace/session ownership, active session status, target role class, and default or active commit availability before persisting the user message.
- **FR-007**: Sending a message MUST atomically persist one `persona_chat_messages` row with `sender=user` and one `queue_outbox` row for `chat-response / generate_persona_chat_reply`.
- **FR-008**: This phase MUST NOT create `persona_agent` messages, call a provider, start the `chat-response` worker, invoke DeepAgent orchestration, import chat transcripts, update PersonaDocument, move PersonaHead, or update profile build/source state.
- **FR-009**: Same-origin Next proxy routes MUST exist for every new Product API route used by the web app.
- **FR-010**: The browser chat client MUST provide typed methods for starting sessions, listing sessions, reading session detail, listing messages, sending a message, and reading response status.
- **FR-011**: Postman smoke coverage for implemented chat APIs MUST be added by copying `docs/logs/postman/root.json` to a versioned file under `docs/logs/postman/version/` and extending that copy, not by editing `root.json`.
- **FR-012**: Module READMEs and task summary docs MUST be updated for edited modules.

### Key Entities *(include if feature involves data)*

- **PersonaChatSessionDetail**: Durable session read model with session metadata, target role display info, and default commit metadata.
- **PersonaChatMessage**: Immutable chat message row exposed through the message list.
- **SendPersonaChatMessageRequest**: Narrow user-authored request containing only `messageText`.
- **SendPersonaChatMessageResponse**: Persisted user message plus pending chat response status.
- **ChatResponseStatus**: Read model describing whether a queued Persona Agent reply is pending, completed, or failed without requiring the worker to run in Phase 1.
- **QueueOutbox Intent**: Durable Postgres handoff for `chat-response / generate_persona_chat_reply`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can start a chat session and reach `/workspaces/:workspaceId/chat/:sessionId` without copying ids manually.
- **SC-002**: A new session page shows an empty state and composer without any fake Persona Agent reply.
- **SC-003**: A sent user message remains visible after refresh because it is persisted in Postgres.
- **SC-004**: Each successful send creates a durable `chat-response` outbox intent with the persisted `userMessageId`.
- **SC-005**: `pnpm typecheck`, `pnpm test`, `pnpm lint`, browser smoke, Postman artifact validation, and `git diff --check` pass or blockers are explicitly reported.

## Assumptions

- Phase 1 is allowed to enqueue `chat-response` intents even though the worker is not started until Phase 2.
- Response status can be computed from durable message/trace/outbox state; Redis/BullMQ is not product truth.
- If request idempotency is not already implemented for message sends, duplicate-message idempotency can be deferred while keeping outbox idempotent per persisted message id.
- No provider-backed behavior is implemented in this phase, but provider readiness is still checked because repository policy requires preflight before implementation.
- The MUI MCP server is not exposed in this session; implementation should follow existing MUI component patterns and record the MCP gap in the summary.
