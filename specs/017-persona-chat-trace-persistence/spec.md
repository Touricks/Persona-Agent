# Feature Specification: Persona Chat Trace Persistence

**Feature Branch**: `017-persona-chat-trace-persistence`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 17: persist Persona Chat sessions, messages, tool calls, and traces.

## User Scenarios & Testing

### User Story 1 - Persist One Persona Chat Turn (Priority: P1)

The backend can save a user message, profile/status tool calls, a chat trace, and the persona-agent message in one transaction.

### User Story 2 - Preserve Tool-Owned Reply Status (Priority: P1)

The saved persona-agent message and chat trace must use the status produced by the `assess_persona_reply_status` tool call.

## Requirements

- **FR-001**: Contracts MUST expose Persona Chat session and tool-call DTO parsers.
- **FR-002**: DB repository MUST create or reuse a Persona Agent and create chat sessions for target roles.
- **FR-003**: DB repository MUST record chat turn messages, tool calls, and traces atomically.
- **FR-004**: DB repository MUST reject chat turns when the status tool call is missing or mismatched.
- **FR-005**: Persona Chat trace MUST record target roles, used commit ids, used profile block ids, tool call ids, and reply status.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show chat persistence writes only chat tables and does not update PersonaDocument, PersonaHead, profile build, or source state.
