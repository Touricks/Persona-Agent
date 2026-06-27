# Research: Persona Commit Runtime

## Decision: Postgres transaction defines commit completion

**Rationale**: `domain_v1.md`, `runtime_flow_v1.md`, and
`persistence_design_v1.md` all define the persona aggregate as commit,
snapshots, documents, and head update. The active PersonaHead must move only
after every row required by the read model is durably written.

**Alternatives considered**:

- Return commit DTOs from the API and persist later: rejected because a later
  persistence failure would leave the browser or answer flow pointing at a
  non-existent commit.
- Write commit first, then documents/head in separate transactions: rejected
  because head could move to a commit without a readable PersonaDocument.

## Decision: Keep persona-core as deterministic policy, not persistence

**Rationale**: The repository already has pure builders for commit,
snapshot, restore, and PersonaDocument assembly. These are useful deterministic
policy functions. They must not be treated as runtime completion because they do
not persist rows or prove head atomicity.

**Alternatives considered**:

- Move all commit logic into API route handlers: rejected because routes should
  delegate business policy and persistence.
- Move deterministic hashing and snapshot rewriting into SQL only: rejected
  because contract tests need pure reproducibility checks and readable policy.

## Decision: Allocate commit number from durable workspace state

**Rationale**: Commit number must be monotonic within a workspace and cannot be
trusted from request DTOs. The implementation should allocate the next number
inside the same transaction that saves the commit and moves head, using current
head/commit state plus unique constraints.

**Alternatives considered**:

- Accept `parentCommit.commitNumber` from route input as authoritative:
  rejected because route-local input can drift from Postgres.
- Use process memory counters: rejected because API/worker processes can
  restart or run concurrently.

## Decision: Commit hash excludes volatile timestamps

**Rationale**: PRD and Appendix require reproducibility for the same
parent/source/pipeline/snapshot input. A wall-clock `createdAt` value would make
the same logical input produce different hashes. The hash input should include
workspace id, parent commit id, trigger, source manifest, pipeline manifest,
snapshot refs or canonical snapshot content hash, and input hash. Commit number
may be included only as a deterministic value derived from durable parent/head
state.

**Alternatives considered**:

- Include `createdAt` in the commit hash: rejected because it breaks retry and
  reproducibility tests.
- Hash only snapshot content: rejected because source and pipeline manifests are
  required audit inputs and affect reproducibility semantics.

## Decision: Preserve immutable historical rows and use new rows for restore

**Rationale**: Restore is a linear history operation in P0. It creates a new
restore commit from target historical snapshots and leaves every historical
commit, snapshot, document, EvidenceRef, and ObservationRecord unchanged.

**Alternatives considered**:

- Move head back to the target commit directly: rejected because restore would
  not have its own audit record.
- Rewrite the target commit into active state: rejected because historical rows
  are immutable.

## Decision: PersonaDocument is a persisted read model

**Rationale**: `PersonaDocument` is consumed by profile UI, answer retrieval,
export, and audit. It must be read by explicit personaCommitId or by resolving
active PersonaHead from Postgres. Building it from route request DTOs does not
prove historical read stability.

**Alternatives considered**:

- Reassemble documents on every route call from supplied snapshots: rejected
  because the route could synthesize data not present in durable history.
- Always read active head and ignore explicit commit id: rejected because
  historical reads and answer trace reproducibility require explicit commit
  pinning.

## Decision: No-change commits are explicit audit records

**Rationale**: PRD v8 allows source merge, correction, restore, and no-change
events to create commits for traceability. A no-change commit should have an
explicit trigger and change summary, even when pattern counts are zero.

**Alternatives considered**:

- Skip no-change commits entirely: rejected because required source/correction
  traceability can be lost.
- Treat no-change as an API success without a commit: rejected because version
  history and audit would not explain the processed input.

## Decision: OpenAPI remains deferred

**Rationale**: `contract_mapping_v1.md` is the behavior-level API authority for
this slice. Route request/response behavior can be locked in contracts without
committing to external OpenAPI compatibility yet.

**Alternatives considered**:

- Generate OpenAPI now: rejected because route behavior is still moving from
  DTO-only to repository-backed persistence.

## Decision: Provider health is not required unless answer/provider code is touched

**Rationale**: Persona commit/read-model runtime is DB-backed and not
provider-backed. If implementation modifies provider-backed answer generation,
constitution and runbook provider preflight applies before those edits.

**Alternatives considered**:

- Always block commit implementation on provider health: rejected because this
  slice can be completed through Postgres without external model calls.
