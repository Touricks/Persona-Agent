# Tasks: Contracts and DTOs

**Input**: Design documents from `specs/002-contracts-dto/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`

**Tests**: Required by Task 2 acceptance: DTO width tests, forbidden-field tests, parser tests, and ownership coverage tests.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Add the parser dependency and prepare package metadata.

- [X] T001 Add `zod` as a runtime dependency for `@persona-memory/contracts` in `packages/contracts/package.json`
- [X] T002 Update package exports for contract modules in `packages/contracts/package.json`

---

## Phase 2: Foundational

**Purpose**: Create the test surface first and establish shared schema primitives.

- [X] T003 Create failing DTO parser and gate tests in `packages/contracts/src/contracts.test.ts`
- [X] T004 Create shared id, timestamp, strict object, and enum schemas in `packages/contracts/src/core.ts`

**Checkpoint**: Tests should exist before story implementation and initially fail until schemas are implemented.

---

## Phase 3: User Story 1 - Parse Canonical Product DTOs (Priority: P1)

**Goal**: Export Zod schemas and types for PersonaMemory v10 product DTO families.

**Independent Test**: `pnpm test` parses representative valid DTOs and rejects structurally invalid values.

### Implementation for User Story 1

- [X] T005 [P] [US1] Implement source, speaker, role, and binding schemas in `packages/contracts/src/source-role.ts`
- [X] T006 [P] [US1] Implement profile build and merge schemas in `packages/contracts/src/profile-build.ts`
- [X] T007 [P] [US1] Implement PersonaDocument profile schemas in `packages/contracts/src/persona-document.ts`
- [X] T008 [P] [US1] Implement version and restore schemas in `packages/contracts/src/version.ts`
- [X] T009 [P] [US1] Implement Persona Chat and transcript schemas in `packages/contracts/src/chat.ts`
- [X] T010 [US1] Re-export all contract schemas and inferred types in `packages/contracts/src/index.ts`

**Checkpoint**: Canonical DTO parser tests pass.

---

## Phase 4: User Story 2 - Enforce LLM-Facing DTO Gates (Priority: P1)

**Goal**: Prove LLM-facing DTOs remain narrow and reject backend-owned fields.

**Independent Test**: Gate tests inspect metadata and strict schemas for width and forbidden-field violations.

### Implementation for User Story 2

- [X] T011 [US2] Implement LLM-facing DTO gate metadata in `packages/contracts/src/gate-metadata.ts`
- [X] T012 [US2] Enforce CandidateObservation and PersonaChatFinalOutput forbidden-field rejection in `packages/contracts/src/contracts.test.ts`

**Checkpoint**: DTO width and forbidden-field tests pass.

---

## Phase 5: User Story 3 - Document Field Ownership and Consumers (Priority: P2)

**Goal**: Document backend-owned DTO field ownership and keep module README inventory current.

**Independent Test**: Ownership coverage tests prove every registered backend-owned DTO field has an allowed owner.

### Implementation for User Story 3

- [X] T013 [US3] Implement backend-owned DTO field ownership metadata in `packages/contracts/src/gate-metadata.ts`
- [X] T014 [US3] Update `packages/contracts/README.md` with current files, implemented logic, dependency, and consumers

**Checkpoint**: Ownership coverage tests and README discipline pass.

---

## Phase 6: Polish & Validation

**Purpose**: Validate the full Task 2 slice and record completion.

- [X] T015 Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T016 Run implementation scans for TODO/FIXME/stub/placeholder/mock/fake/dummy, deprecated DTO exports, and direct BullMQ construction
- [X] T017 Write Task 2 summary in `docs/logs/task_summary/002-contracts-dto.md`
- [X] T018 Commit Task 2 changes after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1.
- User Story 1 and User Story 2 depend on Phase 2.
- User Story 3 depends on User Story 1 and User Story 2 metadata shape.
- Polish depends on all desired user stories being complete.

### User Story Dependencies

- **US1**: Can start after foundational tests and core schemas.
- **US2**: Can start after foundational tests and the LLM-facing schemas from US1.
- **US3**: Can start after DTO field lists exist for ownership metadata.

### Parallel Opportunities

- T005, T006, T007, T008, and T009 touch different DTO family files and are parallelizable after T004.
- Tests can be extended while schema family files are implemented, but final T010 export wiring is sequential.

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete US1 canonical DTO schemas and parser tests.
3. Complete US2 gate metadata/tests before any provider-backed task.
4. Complete US3 ownership documentation before reporting Task 2 done.

### Validation

Run the root gates after implementation:

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```
