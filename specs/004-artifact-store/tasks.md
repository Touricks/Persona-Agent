# Tasks: ArtifactStore and MinIO-Compatible Storage

**Input**: Design documents from `specs/004-artifact-store/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`

**Tests**: Required by Task 4 acceptance: local adapter behavior, MinIO/S3 integration, config rejection, boundary scans, and README discipline.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Add object-store dependencies and package scripts.

- [X] T001 Add AWS SDK S3 dependency and object-store scripts in `packages/object-store/package.json`
- [X] T002 Add root `object-store:check` script in `package.json`

---

## Phase 2: Foundational

**Purpose**: Create interface and test surfaces before adapter implementation.

- [X] T003 Create failing object-store tests in `packages/object-store/src/object-store.test.ts`
- [X] T004 Create typed errors in `packages/object-store/src/errors.ts`
- [X] T005 Create ArtifactStore types in `packages/object-store/src/types.ts`

**Checkpoint**: Tests and contracts should exist before adapter implementations and fail until adapters are implemented.

---

## Phase 3: User Story 1 - Store and Read Artifacts Through a Stable Interface (Priority: P1)

**Goal**: Provide a filesystem-backed local adapter that writes, reads, stats, and deletes artifacts safely.

**Independent Test**: Local adapter tests use an isolated temporary directory and verify path traversal rejection.

### Implementation for User Story 1

- [X] T006 [US1] Implement URI helpers in `packages/object-store/src/artifact-uri.ts`
- [X] T007 [US1] Implement local adapter in `packages/object-store/src/local-artifact-store.ts`
- [X] T008 [US1] Add local adapter assertions in `packages/object-store/src/object-store.test.ts`

**Checkpoint**: Local adapter tests pass without in-memory storage.

---

## Phase 4: User Story 2 - Use MinIO-Compatible S3 Without Owning Product Metadata (Priority: P1)

**Goal**: Provide a MinIO/S3-compatible adapter and env config helper that stores bytes while returning metadata references.

**Independent Test**: S3 adapter tests use the configured local MinIO bucket.

### Implementation for User Story 2

- [X] T009 [US2] Implement config helpers in `packages/object-store/src/config.ts`
- [X] T010 [US2] Implement S3 adapter in `packages/object-store/src/s3-artifact-store.ts`
- [X] T011 [US2] Add MinIO integration assertions in `packages/object-store/src/object-store.test.ts`

**Checkpoint**: MinIO integration tests pass against the repository bucket.

---

## Phase 5: User Story 3 - Document Retention and Metadata Boundaries (Priority: P2)

**Goal**: Keep storage bytes separated from DB-owned metadata, retention, and purge policy.

**Independent Test**: README and scans show no object-store DB writes or product lifecycle ownership.

### Implementation for User Story 3

- [X] T012 [US3] Export object-store public API from `packages/object-store/src/index.ts`
- [X] T013 [US3] Update `packages/object-store/README.md` with files, logic, dependencies, and consumers
- [X] T014 [US3] Add boundary assertions in `packages/object-store/src/object-store.test.ts`

**Checkpoint**: Export surface and docs communicate object-store byte ownership only.

---

## Phase 6: Polish & Validation

**Purpose**: Validate the full Task 4 slice and record completion.

- [X] T015 Run `docker compose ps`, `docker compose --profile setup up minio-init`, `pnpm install --frozen-lockfile`, `pnpm object-store:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T016 Run implementation scans for TODO/FIXME/stub/placeholder/mock/fake/dummy, DB metadata writes in object-store, and direct S3 usage outside `packages/object-store`
- [X] T017 Write Task 4 summary in `docs/logs/task_summary/004-artifact-store.md`
- [X] T018 Commit Task 4 changes after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1.
- User Story 1 depends on Phase 2.
- User Story 2 depends on User Story 1 URI/type contracts.
- User Story 3 depends on stable export surface and adapter boundaries.
- Polish depends on all desired user stories being complete.

### User Story Dependencies

- **US1**: Can start after type and test surfaces exist.
- **US2**: Can start after shared URI and reference contracts exist.
- **US3**: Can start after adapter exports stabilize.

### Parallel Opportunities

- Typed errors and ArtifactStore types can be drafted in parallel.
- Local and S3 adapter tests can be expanded in parallel after shared helpers exist.
- README updates can happen after exports stabilize.

## Implementation Strategy

### MVP First

1. Add dependency and scripts.
2. Write failing tests for local adapter, S3 adapter, config, and boundary rules.
3. Implement shared types/errors/URI helpers.
4. Implement local adapter.
5. Implement S3 adapter and config helper.
6. Export the API, update README, validate, and commit.
