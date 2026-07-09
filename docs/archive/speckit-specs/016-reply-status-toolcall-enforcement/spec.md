# Feature Specification: Reply Status Toolcall Enforcement

**Feature Branch**: `016-reply-status-toolcall-enforcement`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 16: enforce `assess_persona_reply_status` before final Persona Chat replies.

## User Scenarios & Testing

### User Story 1 - Lock Reply Status Before Final Reply (Priority: P1)

Persona Chat must produce a tool-owned `ReplyStatusDecision` after profile retrieval and before any final response provider input is assembled.

### User Story 2 - Prevent Final Model Status Override (Priority: P1)

The final reply provider output must parse only natural language fields and must reject any model-authored `replyStatus`.

## Requirements

- **FR-001**: Contracts MUST expose Zod parsers for reply-status tool input and final reply provider input.
- **FR-002**: Provider surface parser refs MUST point to contracts-owned reply-status/final-reply input schemas.
- **FR-003**: DeepAgent runtime MUST expose a deterministic `assess_persona_reply_status` policy tool implementation.
- **FR-004**: DeepAgent runtime MUST refuse to build final reply provider input without a prior status tool result.
- **FR-005**: Final reply output parsing MUST reject `replyStatus` from provider output.
- **FR-006**: The implementation MUST NOT call external provider endpoints.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm provider-surface:check`, `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show no final reply input builder path that can bypass `assess_persona_reply_status`.
