# Feature Specification: Persona Chat Transcript Import Runtime And UI

**Feature Branch**: `033-chat-transcript-import-runtime-ui`

**Created**: 2026-07-01

**Status**: Draft

**Input**: User description: "Implement Phase 4 only: explicit chat transcript import runtime injection and UI action. Do not change ordinary chat memory behavior or Persona Chat reply generation."

## User Scenarios & Testing

### User Story 1 - Import A Completed Chat Explicitly (Priority: P1)

A user viewing a Persona Chat session with at least one persisted message can choose `Import this chat to memory`, confirm the ownership policy, and receive a durable `agent_chat_transcript` source plus queued Profile Build workflow state.

**Why this priority**: Ordinary chat intentionally does not update long-term memory. The product needs a clear user-triggered path for turning a completed chat transcript into the same source -> profile build workflow used by uploaded conversations.

**Independent Test**: Open a non-empty chat session, click `Import this chat to memory`, confirm the dialog, and verify the page shows the returned `sourceDocumentId` and Profile Build link while the session itself remains ordinary chat state.

**Acceptance Scenarios**:

1. **Given** a workspace chat session with at least one user message, **When** the user confirms `Import this chat to memory`, **Then** the Product API creates or returns an `agent_chat_transcript` source and a queued Profile Build run for the allowed owner role.
2. **Given** the import succeeds, **When** the chat session page renders the result, **Then** it shows `sourceDocumentId`, import policy, and links to Profile Build and Trace.
3. **Given** ordinary chat messages are sent, **When** the chat-response worker completes, **Then** no PersonaDocument, PersonaVersionCommit, PersonaHead, source document, or canonical source rows are created unless the explicit import action is used.

---

### User Story 2 - Runtime Route Works In The Real Server (Priority: P2)

The network Fastify runtime injects `AgentChatTranscriptImportService` so the existing route no longer returns `API_DEPENDENCY_MISSING` in normal local runtime.

**Why this priority**: The route and tests exist, but the running app currently omits the service from the runtime dependency factory/server wiring, so the feature cannot be used through the real UI.

**Independent Test**: Restart the local API/Web/Worker runtime and POST to `/api/workspaces/:workspaceId/chat-transcript-imports`; the route returns a typed success or domain error, not `503 API_DEPENDENCY_MISSING`.

**Acceptance Scenarios**:

1. **Given** the local runtime is started, **When** readiness is checked, **Then** agent chat transcript import repository/service dependencies are included.
2. **Given** a valid import request, **When** the route is called through Fastify or the Next proxy, **Then** it calls the real import service.
3. **Given** a DI-focused app test intentionally omits the service, **When** the route is called, **Then** it may still return `API_DEPENDENCY_MISSING` as a deliberate test-only path.

---

### User Story 3 - Trace Console Remains Read-Only (Priority: P3)

A reviewer can inspect chat import results through existing Trace Console/source/profile build read models, but cannot trigger transcript import from Trace Console.

**Why this priority**: Trace Console is an audit surface. Adding write controls there would violate the read-only trace boundary established in earlier phases.

**Independent Test**: Render Trace Console chat detail and workspace overview and verify no `Import this chat to memory`, `Import transcript`, rerun, or manual DTO write action appears.

**Acceptance Scenarios**:

1. **Given** a chat trace detail page, **When** it renders, **Then** it contains only read-only trace evidence and links.
2. **Given** an imported transcript has source/profile build rows, **When** Trace Console overview reads data, **Then** it may show import/profile-build evidence but still provides no write import button.

### Edge Cases

- Missing chat session must return a typed not-found error.
- Empty chat session must be rejected because no user-authored memory source exists.
- Duplicate import for the same session should return the existing imported source/profile build result or a clear typed conflict; it must not create multiple product-truth imports silently.
- The allowed owner role must be a target role and must not equal the simulated Persona Agent target role.
- Persona Agent messages are context only, assistant system messages are trace only, and neither can update the simulated target profile.
- Next proxy failures must preserve typed Product API error envelopes.

## Requirements

### Functional Requirements

- **FR-001**: The runtime API dependency factory MUST create and expose `AgentChatTranscriptImportService` backed by `AgentChatTranscriptImportRepository`.
- **FR-002**: `createRuntimeApiApp()` MUST pass `agentChatTranscriptImportService` into `createApiApp()` in normal runtime.
- **FR-003**: Runtime readiness MUST include agent chat transcript import repository/service dependencies.
- **FR-004**: `POST /api/workspaces/:workspaceId/chat-transcript-imports` MUST no longer return `API_DEPENDENCY_MISSING` in normal runtime.
- **FR-005**: The import API MUST validate workspace/session ownership, non-empty user messages, target owner policy, and simulated target contamination policy.
- **FR-006**: The import API MUST create or return an `agent_chat_transcript` source and queue the normal Profile Build workflow without directly editing PersonaDocument or PersonaHead.
- **FR-007**: Duplicate imports for the same chat session MUST be idempotent or return a clear typed conflict.
- **FR-008**: The web app MUST add a same-origin Next proxy for `POST /api/workspaces/:workspaceId/chat-transcript-imports`.
- **FR-009**: The chat session page MUST show `Import this chat to memory` only when the session has persisted messages.
- **FR-010**: The import action MUST show a confirmation dialog explaining that ordinary chat does not update memory automatically and that import can update only the user's own profile or relationship memory.
- **FR-011**: The import success state MUST show `sourceDocumentId` and links to Profile Build and Trace.
- **FR-012**: Trace Console MUST NOT include chat import write controls.

### Key Entities

- **Agent Chat Transcript Import Request**: User-confirmed request containing session id, allowed owner role id, policy version, prompt version, optional source document id, retention policy, and model ref.
- **Agent Chat Transcript Source**: Source document with `sourceKind = agent_chat_transcript`, chat session metadata, ownership policy, and retention policy.
- **Transcript Speaker Binding**: Confirmed bindings that map user speaker to the allowed owner target role and persona-agent speaker to context only.
- **Queued Profile Build**: Normal Profile Build run and outbox state created after explicit transcript import.
- **Import UI Result**: Browser state derived from Product API response showing source id, profile build run id, and policy metadata.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A valid non-empty chat session can be imported from the browser without seeing `API_DEPENDENCY_MISSING`.
- **SC-002**: Automated tests prove ordinary chat send/reply paths still do not create long-term memory rows.
- **SC-003**: Automated tests prove the import UI is visible only for non-empty sessions and requires confirmation.
- **SC-004**: Automated tests prove the import route enforces simulated target contamination policy.
- **SC-005**: Browser/API smoke verifies a successful import returns `sourceKind = agent_chat_transcript` and a queued Profile Build run.

## Assumptions

- Existing Task 18 repository and worker implementation remain the canonical import writer for this phase.
- The API may use the current synchronous repository-backed import path while still producing the normal downstream Profile Build outbox.
- Provider gate is not required for implementation because this phase does not call external model endpoints; it only queues profile-build work.
- MUI component choices follow existing local patterns if MUI MCP tooling is unavailable.
