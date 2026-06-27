# Commit Runtime Contracts

## Purpose

Persona commit runtime converts verified aggregation inputs into durable
versioned persona memory. Runtime completion means Postgres contains the commit,
snapshots, PersonaDocuments, and active head movement in one transaction.

## Source Authority

- Product behavior: `docs/prd/PRD_v8.md`
- Domain/runtime behavior:
  `docs/core/architecture/domain_v1.md` and
  `docs/core/architecture/runtime_flow_v1.md`
- Backend boundary: `docs/core/architecture/backend_v1.md`
- Behavior-level API: `docs/core/contracts/contract_mapping_v1.md`
- Persistence rules:
  `docs/self-use/stage2_docs/persistence_design_v1.md`

## Commit Build Route Contract

Route: `POST /api/workspaces/{workspaceId}/persona-commits/build`

Request behavior:

```text
{
  trigger,
  parentCommitId?,
  sourceManifest,
  pipelineManifest,
  snapshotSeeds or aggregationSnapshotRefs,
  inputHash?,
  correlationId?
}
```

Success behavior:

```text
{
  commit,
  snapshots,
  documents,
  head,
  auditSummary
}
```

Rules:

- Route validates request and delegates persistence to PersonaRepository.
- Route must not trust route-provided current head or commit number.
- Route must not synthesize final commit/head/document state without Postgres.
- Commit number is allocated from durable workspace state.
- Commit hash is built from canonical deterministic input and excludes volatile
  timestamps.
- Success response is based on persisted rows after transaction commit.

Failure behavior:

| Failure | Response code class | Error code |
| --- | --- | --- |
| DB unavailable | 5xx | `dependency_unavailable` |
| missing parent/head conflict | 409 | `head_conflict` or `invalid_reference` |
| invalid snapshot seed/ref | 400 | `invalid_reference` |
| transaction conflict | 409/503 | `retryable_conflict` |
| migration missing | 503 | `runtime_not_ready` |

## Commit Transaction Contract

Atomic writes:

```text
persona_repository_commits
persona_snapshots
persona_documents
persona_heads
```

Required sequence inside one transaction:

1. Verify workspace and parent/head state.
2. Allocate next commit number.
3. Build or verify deterministic commit hash and ids.
4. Insert immutable PersonaRepositoryCommit.
5. Insert immutable PersonaSnapshot rows.
6. Insert immutable PersonaDocument rows.
7. Update or insert PersonaHead to active commit.
8. Commit transaction.

Rules:

- Any failure before transaction commit rolls back all writes.
- PersonaHead must not move before all commit read-model rows are durable.
- Historical rows are insert-only for this slice.
- Retry of the same logical command may return idempotent success if the same
  commit hash already exists with equivalent rows.

## Commit Hash Contract

Input:

```text
{
  workspaceId,
  parentCommitId,
  commitNumber,
  trigger,
  sourceManifest,
  pipelineManifest,
  snapshotRefs,
  snapshotContentHash,
  inputHash,
  changeSummary
}
```

Rules:

- Canonical JSON key sorting is required.
- `createdAt`, `generatedAt`, request arrival time, and route clock values are
  excluded.
- Same logical input produces the same `commitHash`.
- Commit id is deterministic from `commitHash`.
- Snapshot ids are deterministic from commit id and person id.

## Restore Route Contract

Route: `POST /api/workspaces/{workspaceId}/persona-commits/restore`

Request behavior:

```text
{
  targetCommitId,
  restoreReason?,
  correlationId?
}
```

Success behavior:

```text
{
  commit,
  snapshots,
  documents,
  head,
  auditSummary
}
```

Rules:

- Route loads current head, current commit, target commit, and target snapshots
  from Postgres.
- Restore creates a new commit with trigger `restore`.
- Restore snapshots are new rows for the restore commit, derived from target
  historical snapshots.
- Target and intermediate commits remain unchanged and readable.
- Head moves to the new restore commit only after restore transaction commits.

## No-Change Commit Contract

Rules:

- No-change is a real commit when PRD traceability requires it.
- `trigger` is `no_change`.
- Change summary explicitly records zero or unchanged counts.
- PersonaHead moves only after the no-change commit transaction succeeds.
- No-change commit may carry forward snapshot content, but it still writes new
  commit-scoped snapshot/document rows or uses a documented immutable reference
  strategy accepted by tests.

## Prohibited Final Runtime Patterns

- In-memory final commit repository.
- Fake snapshot rows in final chain.
- Hardcoded PersonaDocument success payloads.
- Route-local current head objects as persistence truth.
- Updating historical commits, snapshots, documents, EvidenceRefs, or
  ObservationRecords in place.
- Moving PersonaHead outside the commit transaction.
