# Feature Specification: Persona Chat Trace Detail UI And Proxies

**Feature Branch**: `032-chat-trace-detail-ui`

**Created**: 2026-07-01

**Status**: Draft

**Input**: User description: "Implement Phase 3 only: Trace Console chat detail UI and same-origin proxies. Do not implement new chat generation behavior, transcript import, or write actions."

## User Scenarios & Testing

### User Story 1 - Open Message-Level Chat Trace (Priority: P1)

A developer or product reviewer opens a completed Persona Chat message trace from the chat page and can verify the durable runtime chain for that one reply.

**Why this priority**: The current chat UI can show a generated reply, but there is no direct browser path to prove role resolution, profile block retrieval, reply-status assessment, final provider generation, and durable message save order.

**Independent Test**: Start from a completed chat session, click `Open Trace` on the persona reply, and verify the trace detail page shows tool calls in order, the saved reply status, and no write controls.

**Acceptance Scenarios**:

1. **Given** a chat session with one completed user message and persona reply, **When** the user clicks `Open Trace` on the persona reply, **Then** the browser opens `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId`.
2. **Given** the message-level trace is loaded, **When** the user reviews the ordered tool calls, **Then** `assess_persona_reply_status` is visibly before the final `persona.reply.generate.v1` provider call.
3. **Given** the saved persona message has `replyStatus`, **When** the trace detail renders, **Then** the saved status matches the reply-status tool output.

---

### User Story 2 - Open Session-Level Chat Trace (Priority: P2)

A reviewer can open a session-level trace view showing session metadata, target role, active/default commit, message count, tool call count, trace count, and reply-status summary.

**Why this priority**: Existing Fastify APIs expose session trace data, but the web app only shows overview rows and does not expose the session detail route.

**Independent Test**: Navigate to `/workspaces/:workspaceId/trace/chat/:sessionId` and verify session metadata and summary counts render from durable API data.

**Acceptance Scenarios**:

1. **Given** a chat session with messages and traces, **When** the session trace route loads, **Then** it displays the target role, commit metadata, message count, tool call count, trace count, and reply-status audit summary.
2. **Given** a missing session id, **When** the route loads, **Then** a stable typed 404 error is shown.

---

### User Story 3 - Trace Overview Links To Chat Detail (Priority: P3)

Trace Console overview rows link to chat trace detail when persisted chat traces exist.

**Why this priority**: Overview rows are useful only if reviewers can navigate to the detailed evidence behind a chat trace.

**Independent Test**: Render Trace Console overview with a chat row and verify a detail link points to the chat session trace path.

**Acceptance Scenarios**:

1. **Given** Trace Console overview contains chat traces, **When** the overview page renders, **Then** it includes links to session-level trace detail.
2. **Given** a user message has a message-level trace, **When** the chat page renders the persona reply, **Then** the reply includes a secondary `Open Trace` link to message-level detail.

### Edge Cases

- Missing workspace/session/message ids must produce stable error UI from typed API errors.
- Missing trace rows must not create fake trace data or expose write actions.
- Tool calls may be absent or failed; the UI must still render ordered evidence and failure summaries.
- Provider payloads must remain summarized/redacted; full raw provider payload and secrets must not appear.

## Requirements

### Functional Requirements

- **FR-001**: The web app MUST add same-origin Next proxies for Trace Console overview, chat session trace detail, and chat message trace detail.
- **FR-002**: `trace-console-client.ts` MUST default to same-origin `/api` paths and MUST NOT hardcode localhost when env is unset.
- **FR-003**: The web app MUST add `/workspaces/:workspaceId/trace/chat/:sessionId` and `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` read-only routes.
- **FR-004**: The message-level trace page MUST show the user message, persona-agent reply, target role ids, used commit ids, used profile block ids, ordered tool calls, reply-status result, final provider summary, saved message reply status, and policy/prompt/schema versions where available.
- **FR-005**: The session-level trace page MUST show session metadata, target role, active/default commit, message count, tool call count, trace count, and reply-status summary.
- **FR-006**: The chat session page MUST include a secondary `Open Trace` link for completed persona replies with trace evidence, targeting the message-level trace route.
- **FR-007**: Trace Console overview MUST link chat trace rows to session-level chat trace detail when durable chat traces exist.
- **FR-008**: The UI MUST visibly prove that reply-status assessment happened before final response generation and that saved message status equals the reply-status tool output.
- **FR-009**: Trace Console MUST remain read-only with no write buttons, rerun buttons, manual DTO builders, or transcript import actions.
- **FR-010**: Trace UI MUST NOT expose raw secrets, raw full PersonaDocument JSON, or raw provider payload beyond redacted summaries.

### Key Entities

- **Chat Trace Session Detail**: Durable read model for one persona chat session, including session metadata, messages, tool calls, traces, worker/outbox evidence, and reply-status summary.
- **Chat Trace Message Detail**: Durable read model for one user message and its persona reply, including ordered tool calls, final trace, saved reply status, provider/prompt/schema metadata, and evidence ids.
- **Trace Overview Row**: Workspace-scoped trace summary row that links to trace details without allowing writes.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A completed chat reply can be opened from the chat page into message-level Trace Console detail in one click.
- **SC-002**: Automated tests prove ordered tool calls render with reply-status before final provider response.
- **SC-003**: Automated tests prove no Trace Console write controls or manual DTO builder text appear.
- **SC-004**: Browser smoke verifies a Phase 2 completed chat response renders profile block retrieval, reply-status assessment, final provider summary, and saved reply status in Trace Console.

## Assumptions

- Existing Fastify Product API routes already provide the necessary chat trace read models.
- This phase may extend web read components and client parsing, but it will not change chat generation behavior.
- Provider gate is not required for implementation because this phase reads existing durable trace data only; manual smoke can reuse the Phase 2 completed chat response.
- MUI component choices follow existing local patterns if MUI MCP tooling is unavailable.
