# Feature Specification: Profile Build Workflow Skeleton

**Feature Branch**: `010-profile-build-workflow-skeleton`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 10: implement Profile Build workflow skeleton from `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` and `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md`.

## User Scenarios & Testing

### User Story 1 - Start a Durable Profile Build Run (Priority: P1)

API consumers can start a profile build run from imported sources, confirmed speaker bindings, and classified roles.

**Why this priority**: Profile extraction, merge, and version save cannot run until a durable build run and queue intent exist.

**Independent Test**: API integration imports a source, binds speakers, creates target/context/other roles, starts a build, and verifies `profile_build_runs`, `profile_build_steps`, and `queue_outbox`.

**Acceptance Scenarios**:

1. **Given** parsed source documents, confirmed bindings, and target role ids, **When** `POST /api/workspaces/:workspaceId/profile-builds` is called, **Then** a queued build run and pending `profile-build` outbox row are written in one transaction.
2. **Given** missing confirmed bindings or invalid role class, **When** start build is requested, **Then** the API rejects the request before enqueueing.

---

### User Story 2 - Worker Start Handler Skeleton (Priority: P1)

The profile-build worker can consume `start_profile_build` tasks idempotently and record workflow skeleton state.

**Why this priority**: Later extraction/merge/version workers need a durable run state and trace rows to resume from.

**Independent Test**: Repository/worker test calls the handler twice for the same run and verifies only one set of deterministic step/tool rows exists.

**Acceptance Scenarios**:

1. **Given** a queued profile build run, **When** the `start_profile_build` handler runs, **Then** the run becomes `running` and skeleton workflow steps/tool calls are recorded.
2. **Given** the same task is delivered again, **When** the handler reruns, **Then** deterministic ids/idempotency keys prevent duplicate skeleton rows.

### Edge Cases

- This slice must not call a provider, extract profile patches, merge profile memory, create PersonaVersionCommit, write PersonaDocument, or move PersonaHead.
- Redis/BullMQ is runtime transport only; Postgres `queue_outbox` stores durable intent.
- Worker handler must parse typed queue payloads and use repository/service methods.
- All source speakers for selected source documents must have confirmed bindings before a build can start.

## Requirements

### Functional Requirements

- **FR-001**: API MUST expose `POST /api/workspaces/:workspaceId/profile-builds` with Zod request parsing.
- **FR-002**: Start build MUST validate source documents belong to the workspace and are parsed or warning.
- **FR-003**: Start build MUST validate every source speaker for selected sources has one confirmed binding.
- **FR-004**: Start build MUST validate target role ids are `target`, context role ids are `context`, and other role ids are `other`.
- **FR-005**: Start build MUST create a `profile_build_runs` row with status `queued`.
- **FR-006**: Start build MUST create initial `profile_build_steps` rows for the skeleton workflow.
- **FR-007**: Start build MUST create a pending `queue_outbox` row for `profile-build/start_profile_build` with deterministic job id.
- **FR-008**: Worker start handler MUST mark the run `running` and write idempotent workflow toolcall skeleton rows.
- **FR-009**: Worker start handler MUST be safe on duplicate delivery.
- **FR-010**: Touched module README files MUST list current code files, business logic, dependencies, and consumers.

### Key Entities

- **ProfileBuildRun**: Durable top-level run state.
- **ProfileBuildStep**: Durable step trace row for Trace Console.
- **WorkflowToolCall**: Controlled workflow toolcall trace row.
- **QueueOutboxRow**: Durable profile-build queue publication intent.
- **StartProfileBuildRequest**: API request scope for source documents and role classes.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Repository tests prove start-build transaction writes run, steps, and outbox.
- **SC-002**: Worker tests prove start handler marks running and does not duplicate deterministic skeleton rows.
- **SC-003**: API integration tests prove the public start-build route validates source/binding/role readiness.
- **SC-004**: `pnpm contracts:check`, `pnpm db:check`, `pnpm worker:check`, `pnpm api:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-005**: Scans show no provider calls, no PersonaVersionCommit/PersonaDocument/PersonaHead writes, no `/test`, no manual DTO builder, and no disallowed implementation markers in touched implementation files.

## Assumptions

- Task 8 source import and Task 9 role binding APIs are available for setup and validation.
- Task 10 only prepares and starts the workflow; extraction, merge, and version save are later tasks.
- Existing DB schema already contains required profile build, workflow toolcall, outbox, and worker tables.
