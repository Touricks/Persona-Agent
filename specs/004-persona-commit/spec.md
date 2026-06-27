# Feature Specification: Persona Commit Runtime

**Feature Branch**: `004-persona-commit`

**Created**: 2026-06-27

**Status**: Draft

**Input**: User description: "Implement the Persona commit/read-model gap
defined by docs/core after evidence validation and aggregation inputs are
complete or explicitly verified. Make PersonaRepositoryCommit, PersonaSnapshot,
PersonaHead, PersonaDocument, and restore behavior durable, atomic,
reproducible, and commit-pinned instead of DTO-only/stateless."

**Product And Design Sources**:

- `docs/prd/PRD_v8.md`
- `docs/prd/Appendix_v8.md`
- `docs/core/architecture/domain_v1.md`
- `docs/core/architecture/runtime_flow_v1.md`
- `docs/core/architecture/backend_v1.md`
- `docs/core/contracts/contract_mapping_v1.md`
- `docs/core/testing/test_strategy_v1.md`
- `docs/core/implementation/runbook_local_dev.md`
- `docs/self-use/stage2_docs/persistence_design_v1.md`

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Finalize Persona Commit Atomically (Priority: P1)

As a user who has validated evidence and aggregation inputs ready, I need a
persona commit to create commit, snapshot, PersonaDocument, and PersonaHead
state in one durable transaction so that the active persona never points to a
partial or failed read model.

**Why this priority**: `PersonaHead` correctness is the release blocker for
PersonaDocument and answer reproducibility. The system is not complete if a
route returns synthesized commit DTOs without durable state.

**Independent Test**: Run a Postgres integration test that injects a snapshot or
document write failure inside commit finalization and verifies the transaction
rolls back and the previous PersonaHead remains active.

**Acceptance Scenarios**:

1. **Given** a workspace with a valid current head and aggregation inputs,
   **When** commit finalization succeeds, **Then** the system persists
   PersonaRepositoryCommit, PersonaSnapshot rows, PersonaDocument rows, and the
   new PersonaHead in one transaction.
2. **Given** one snapshot or document write fails, **When** commit finalization
   runs, **Then** no partial commit is visible and PersonaHead remains unchanged.

---

### User Story 2 - Read Commit-Pinned PersonaDocument (Priority: P1)

As a user viewing a persona profile or starting an answer, I need
PersonaDocument reads to resolve either an explicit personaCommitId or the
active head through Postgres so that historical reads are stable after newer
commits are created.

**Why this priority**: PersonaDocument and Answer must be commit-pinned. A
route-local PersonaDocument assembled from request DTOs cannot prove history
stability or answer commit coverage.

**Independent Test**: Create two commits in Postgres, read a PersonaDocument by
the first commit id after the second commit becomes head, and verify the first
document content remains unchanged.

**Acceptance Scenarios**:

1. **Given** commit A and commit B exist for the same workspace and person,
   **When** the user requests a document by commit A id, **Then** the document
   is read from commit A even if PersonaHead points to commit B.
2. **Given** the user omits commit id and requests active document behavior,
   **When** the route resolves active head, **Then** it reads the document for
   PersonaHead.activeCommitId from Postgres.

---

### User Story 3 - Restore Historical Commit As New Commit (Priority: P1)

As a user restoring a previous persona version, I need restore to create a new
linear restore commit while preserving all historical commits, snapshots,
documents, EvidenceRef rows, and ObservationRecord rows.

**Why this priority**: Restore is a core versioning invariant in PRD v8. It
must not rewrite history or delete intermediate commits.

**Independent Test**: Create two commits, restore the first, and verify the
restore operation creates a third commit whose snapshot content equals the
target historical snapshot while the first and second commits remain readable.

**Acceptance Scenarios**:

1. **Given** commits A and B exist, **When** the user restores commit A,
   **Then** the system creates commit C with trigger `restore` and moves head to
   C only after the restore transaction succeeds.
2. **Given** restore C is created, **When** the user reads commits A and B,
   **Then** their commit, snapshot, and document rows are unchanged.

---

### User Story 4 - Audit Commit Manifests And No-Change Commits (Priority: P2)

As an operator using `/test` or version history, I need commit audit data to
show parentCommitId, commitHash, commitNumber, source manifest, pipeline
manifest, snapshot refs, and change summary so that no-change, correction, and
restore behavior is explainable.

**Why this priority**: Commit auditability is required for debugging and for
proving reproducibility, but it follows the atomic commit/read-model P1 path.

**Independent Test**: Create a no-change commit and verify list/audit output
includes trigger, manifests, snapshot refs, and an explicit no-change summary
without mutating historical rows.

**Acceptance Scenarios**:

1. **Given** aggregation inputs contain no effective persona changes but PRD
   traceability requires a commit, **When** finalization runs, **Then** a
   `no_change` commit is recorded with explicit audit summary.
2. **Given** commit history is requested, **When** the system lists commits,
   **Then** each commit includes parent, hash, number, manifests, snapshot refs,
   and change summary.

### Edge Cases

- Commit build is requested before evidence validation and aggregation inputs
  are complete or explicitly verified.
- Two commit finalizations race in the same workspace.
- A retry submits the same parent/source/pipeline/snapshot input after a
  previous successful commit.
- Snapshot generation succeeds but PersonaDocument persistence fails.
- PersonaHead row does not exist for a new workspace.
- Restore target commit is missing or belongs to another workspace.
- Restore target snapshot set is incomplete for its snapshotRefs.
- Historical PersonaDocument is requested for an unknown person id or commit id.
- Commit hash generation accidentally includes volatile timestamps and breaks
  reproducibility.
- No-change commit is required for traceability but has zero affected pattern
  count.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST follow `docs/core/architecture/domain_v1.md`,
  runtime/backend/contracts/testing docs, and
  `persistence_design_v1.md` for commit/read-model implementation.
- **FR-002**: System MUST NOT generate full OpenAPI in this slice; behavior
  contracts come from `docs/core/contracts/contract_mapping_v1.md`.
- **FR-003**: Implementation MUST use TDD and write or update failing tests
  before code changes.
- **FR-004**: Final runtime chain MUST NOT use in-memory commit repositories,
  route-local synthesized commit state, fake snapshots, hardcoded
  PersonaDocuments, sample personas, or static DTO-only success.
- **FR-005**: Commit, snapshots, PersonaDocuments, and PersonaHead update MUST
  be persisted in one Postgres transaction.
- **FR-006**: If any commit, snapshot, document, or head write fails inside
  finalization, the transaction MUST roll back and the prior PersonaHead MUST
  remain active.
- **FR-007**: Historical commit, snapshot, PersonaDocument, EvidenceRef, and
  ObservationRecord rows MUST NOT be mutated in place.
- **FR-008**: Restore MUST create a new restore commit and MUST NOT delete or
  rewrite historical commits, snapshots, documents, EvidenceRefs, or
  ObservationRecords.
- **FR-009**: PersonaDocument and Answer behavior MUST read by explicit
  personaCommitId or by resolving active head through Postgres.
- **FR-010**: Commit number MUST be monotonic within a workspace and allocated
  from durable workspace commit state, not trusted from route input.
- **FR-011**: Commit hash MUST be reproducible for the same workspace, parent,
  trigger, source manifest, pipeline manifest, snapshot refs/content input, and
  input hash. It MUST NOT depend on volatile timestamps.
- **FR-012**: Commit ids and snapshot ids MUST be deterministic from the commit
  hash and person ids.
- **FR-013**: `POST /api/workspaces/{workspaceId}/persona-commits/build` MUST
  use repositories and durable transaction behavior instead of returning only
  pure in-memory DTOs.
- **FR-014**: `POST /api/workspaces/{workspaceId}/persona-documents/build` MUST
  read commit-pinned PersonaDocument rows from persistence. It MAY trigger a
  documented boundary response if the requested document does not exist.
- **FR-015**: `POST /api/workspaces/{workspaceId}/persona-commits/restore`
  MUST create a new restore commit through the same atomic transaction boundary.
- **FR-016**: No-change commits MUST be represented explicitly when required by
  PRD traceability and must include an auditable change summary.
- **FR-017**: Commit audit MUST expose parentCommitId, commitHash,
  commitNumber, source manifest, pipeline manifest, snapshot refs, and change
  summary without exposing database internals.
- **FR-018**: No `TODO`, `FIXME`, `stub`, `placeholder`, `mock`, `fake`, or
  `dummy` tokens may remain in implementation files under `apps/` or
  `packages/`.
- **FR-019**: Every changed direct module under `apps/` or `packages/` MUST
  update or verify its local README inventory in the same change.

### Key Entities *(include if feature involves data)*

- **PersonaRepositoryCommit**: Immutable workspace commit log entry containing
  parent, trigger, commit number, commit hash, manifests, snapshot refs, and
  change summary.
- **PersonaSnapshot**: Immutable full logical snapshot for one person in one
  commit.
- **PersonaHead**: Workspace active commit pointer. It moves only after commit
  transaction success.
- **PersonaDocument**: Commit-pinned read model for UI, answer, export, and
  audit.
- **PersonaCommitBuildCommand**: Durable command inputs for source/correction/
  restore/no-change finalization after aggregation inputs are ready.
- **PersonaRestoreCommand**: Command selecting a target historical commit and
  producing a new restore commit.
- **PersonaCommitAuditSummary**: Redacted commit/version history view for
  `/test`, profile version history, and debug reports.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Migration smoke test proves commit/read-model tables exist with
  required constraints.
- **SC-002**: Atomicity integration test proves injected snapshot/document
  failure leaves PersonaHead unchanged.
- **SC-003**: Commit numbers are monotonic within a workspace under sequential
  and racing finalization tests.
- **SC-004**: Commit hash reproducibility test passes for identical
  parent/source/pipeline/snapshot input.
- **SC-005**: Historical PersonaDocument read returns identical content before
  and after newer head movement.
- **SC-006**: Restore creates a new commit and preserves all historical rows.
- **SC-007**: API route tests verify persisted commit/document behavior rather
  than route-local DTO synthesis.
- **SC-008**: No-change commit is explicit and auditable.

## Assumptions

- Evidence validation and aggregation inputs are complete or explicitly
  verified before implementation starts.
- This slice is DB-backed and requires this repository's Postgres on host
  `5433`; Redis is required only if implementation wires post-commit jobs.
- This slice does not implement full answer generation. It only preserves the
  commit-pinned read contract needed by PersonaDocument and future Answer.
- Current executable manifest may still declare Node.js `>=24.14.0`, while
  docs/core records Node.js `>=25`; implementation must avoid Node 25-only APIs
  unless the runtime target is amended.
- Existing pure persona-core builders are allowed as deterministic policy code,
  but final API/worker behavior must persist through `packages/db`.
