# Feature Specification: Persona Chat Profile Read Tools

**Feature Branch**: `015-persona-chat-profile-read-tools`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 15: implement Persona Chat profile read tools.

## User Scenarios & Testing

### User Story 1 - Retrieve Profile Context As String Blocks (Priority: P1)

Persona Chat can retrieve workspace roles, role profile sections, relationship memories, and topic memories through registered read tools that return string block wrappers.

### User Story 2 - Keep PersonaDocument JSON Out Of Tool Results (Priority: P1)

Profile read tools must read from derived profile blocks and must not expose raw PersonaDocument rows or full DTO JSON to the final model.

## Requirements

- **FR-001**: Contracts MUST expose Zod parsers for the four Persona Chat profile read tool inputs and the string block output wrapper.
- **FR-002**: DB read behavior MUST use active PersonaHead by default and support an explicit existing commit id override.
- **FR-003**: Role, relationship, and topic reads MUST return string `ProfileBlock` content from `persona_profile_blocks`.
- **FR-004**: Workspace role listing MUST return a string roles block rather than raw DB rows.
- **FR-005**: DeepAgent runtime MUST bind the registered profile read tool surfaces with `persona_chat` caller permission and no DB write permission.
- **FR-006**: Profile read implementation MUST NOT query `persona_documents` or return full PersonaDocument JSON.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm provider-surface:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show profile read tool implementation has no provider transport calls, no write SQL, and no raw PersonaDocument reads.
