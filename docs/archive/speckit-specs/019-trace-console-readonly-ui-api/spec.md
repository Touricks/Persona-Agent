# Feature Specification: Trace Console Read-Only UI/API

**Feature Branch**: `019-trace-console-readonly-ui-api`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 19: expose read-only Trace Console API and MUI UI backed by persisted product rows.

## User Scenarios & Testing

### User Story 1 - Inspect Workspace Trace Overview (Priority: P1)

A developer can read workspace trace summaries for imports, profile builds, Persona Chat, queue outbox, worker runs, and trace issues without creating or mutating product state.

### User Story 2 - Inspect One Profile Build Run (Priority: P1)

A developer can open a profile build trace and see run state, steps, workflow tool calls, provider traces, version commits, head movements, and trace issues.

### User Story 3 - Inspect One Persona Chat Turn (Priority: P1)

A developer can open a chat trace and see messages, tool calls, saved traces, and a reply-status audit proving status tool calls exist before final Persona messages.

## Requirements

- **FR-001**: Contracts MUST expose Trace Console overview, profile-build detail, chat detail, and trace issue schemas.
- **FR-002**: DB access MUST be read-only and use persisted product tables only.
- **FR-003**: Product API MUST expose GET-only Trace Console routes.
- **FR-004**: Web UI MUST render read-only Trace Console state and must not add `/test`, manual DTO builders, fixture importers, or write controls.
- **FR-005**: Trace Console must show reply-status toolcall presence for Persona Chat traces.
- **FR-006**: MUI MCP unavailability must be documented if the configured docs tools are not exposed.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm db:check`, `pnpm api:check`, `pnpm web:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show no `/test` route, no manual DTO builder UI, and no write SQL in Trace Console repository or API routes.
