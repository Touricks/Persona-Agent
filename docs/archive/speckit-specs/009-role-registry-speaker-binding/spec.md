# Feature Specification: Role Registry and Per-Source Speaker Binding

**Feature Branch**: `009-role-registry-speaker-binding`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 9: implement Role Registry and per-source Speaker Binding from `docs/persona_memory_v10/product/PRD_v10.md` role sections, `docs/persona_memory_v10/architecture/01-contracts-dto.md`, and `docs/persona_memory_v10/architecture/02-persistence-postgres.md`.

## User Scenarios & Testing

### User Story 1 - Manage Workspace Roles (Priority: P1)

API consumers can create, list, and update workspace roles with explicit `target`, `context`, or `other` profile class.

**Why this priority**: Profile Build cannot start until workspace roles and role classes are durable user-confirmed policy.

**Independent Test**: API integration creates a workspace role, lists it, updates its profile class, and verifies Postgres state through the repository.

**Acceptance Scenarios**:

1. **Given** a workspace, **When** `POST /api/workspaces/:workspaceId/roles` is called, **Then** a workspace role is created with display name, aliases, and profile class.
2. **Given** an existing role, **When** `PATCH /api/workspaces/:workspaceId/roles/:roleId` changes profile class, **Then** the returned role and stored row reflect `target`, `context`, or `other`.

---

### User Story 2 - Bind Source Speaker to Existing Role (Priority: P1)

API consumers can bind one source-local speaker to an existing workspace role.

**Why this priority**: Source speaker labels are document-local; profile build needs source-level bindings to stable workspace roles.

**Independent Test**: API integration imports a source, creates a role, binds a source speaker to that role, and verifies `speaker_role_bindings`.

**Acceptance Scenarios**:

1. **Given** an imported source speaker and existing workspace role, **When** the binding route is called with `bind_existing`, **Then** a confirmed binding row connects that source speaker to that workspace role.
2. **Given** a previous confirmed binding for the same source speaker, **When** a new binding is confirmed, **Then** the current confirmed row is updated so the source speaker still has exactly one confirmed binding.

---

### User Story 3 - Create Role During Binding or Mark Speaker Unknown/Ignore (Priority: P2)

API consumers can bind a source speaker by creating a new workspace role, or mark the source speaker as unknown or ignored.

**Why this priority**: Real imports often contain speakers that do not yet exist in the workspace registry or should not enter profile memory.

**Independent Test**: Repository tests confirm `create_new`, `unknown`, and `ignore` actions persist correct binding rows and role policy.

**Acceptance Scenarios**:

1. **Given** a source speaker, **When** binding with `create_new`, **Then** role creation and binding confirmation are atomic.
2. **Given** a source speaker, **When** binding with `unknown` or `ignore`, **Then** no workspace role id is stored on the binding.

### Edge Cases

- Role profile class is product policy, not evidence-backed identity fact.
- LLM/provider output must not set role ids, merge roles, or choose target/context/other.
- Binding must be source-level; workspace roles remain cross-source.
- Provider-backed extraction is not executed in this slice.
- Parser/source import behavior must remain unchanged from Task 8.

## Requirements

### Functional Requirements

- **FR-001**: API MUST expose `POST /api/workspaces/:workspaceId/roles` to create workspace roles.
- **FR-002**: API MUST expose `GET /api/workspaces/:workspaceId/roles` to list workspace roles.
- **FR-003**: API MUST expose `PATCH /api/workspaces/:workspaceId/roles/:roleId` to update display name, aliases, or profile class.
- **FR-004**: API MUST expose `GET /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers` to list source-local speakers and current bindings.
- **FR-005**: API MUST expose `POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings` to confirm `bind_existing`, `create_new`, `unknown`, or `ignore`.
- **FR-006**: `bind_existing` MUST require a workspace role from the same workspace.
- **FR-007**: `create_new` MUST create the workspace role and confirmed binding atomically.
- **FR-008**: `unknown` and `ignore` MUST persist binding without a workspace role id.
- **FR-009**: A source speaker MUST have at most one confirmed binding after each binding operation.
- **FR-010**: Touched module README files MUST list current code files, business logic, dependencies, and consumers.

### Key Entities

- **WorkspaceRole**: Cross-source role registry row with display name, aliases, and profile class.
- **SourceSpeaker**: Source-local speaker label produced by source import.
- **SpeakerRoleBinding**: Per-source binding row connecting source speaker to workspace role, unknown, or ignored action.
- **ConfirmSpeakerBindingRequest**: User action request for source speaker binding.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Repository tests prove role creation, role class updates, existing-role binding, create-new binding, unknown binding, and ignore binding.
- **SC-002**: API integration tests prove role endpoints and binding endpoints operate against imported source speaker rows.
- **SC-003**: `pnpm contracts:check`, `pnpm db:check`, `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-004**: Scans show no provider calls, no `/test`, no manual DTO builder, and no disallowed implementation markers in touched implementation files.

## Assumptions

- Task 8 source import rows exist and are reused by Task 9 tests.
- Existing Task 3 DB tables satisfy the role and binding schema required by this slice.
- Role suggestions and automated merge/split are future work; Task 9 implements user-confirmed operations only.
