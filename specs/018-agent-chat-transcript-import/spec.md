# Feature Specification: Agent Chat Transcript Import

**Feature Branch**: `018-agent-chat-transcript-import`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 18: explicitly import Persona Chat transcripts into the profile-build workflow.

## User Scenarios & Testing

### User Story 1 - Import a Chat as a Conversation Source (Priority: P1)

After a user explicitly confirms import, the backend converts the Persona Chat session into an `agent_chat_transcript` source document with user messages retained as canonical evidence and persona-agent messages treated as context only.

### User Story 2 - Enforce User-Owned Update Scope (Priority: P1)

The import action can target only the user-owned owner role and can use the persona-agent target role only as relationship context.

### User Story 3 - Queue the Normal Profile Build Workflow (Priority: P1)

The import action must enqueue the existing Profile Build workflow instead of writing PersonaDocument, PersonaHead, or version rows directly.

## Requirements

- **FR-001**: Contracts MUST expose a backend-owned chat transcript import request and response.
- **FR-002**: Queue payloads MUST carry the allowed update owner role and profile-build policy versions.
- **FR-003**: DB import MUST persist an `agent_chat_transcript` source document, source speakers, canonical transcript messages, import quality, confirmed speaker bindings, and a queued profile build in one workflow.
- **FR-004**: User messages MUST bind to the allowed update owner role classified as `target`.
- **FR-005**: Persona-agent messages MUST bind to the chat session target role classified as `context`.
- **FR-006**: Import MUST reject attempts where the allowed owner role is the simulated persona target role or is not classified as `target`.
- **FR-007**: Import MUST not write PersonaDocument, PersonaVersionCommit, PersonaHead, or profile block rows.
- **FR-008**: API and worker surfaces MUST parse Zod contracts and map repository errors to typed failures.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm db:check`, `pnpm api:check`, `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Tests prove import creates only source/binding/profile-build queue state and rejects simulated target contamination.
