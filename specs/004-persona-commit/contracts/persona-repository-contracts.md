# Persona Repository Contracts

## Purpose

PersonaRepository owns persistence for commits, snapshots, documents, active
head, restore seed loading, commit history, and commit-pinned document reads.
It is the only boundary allowed to move PersonaHead.

## Table Contract

### `persona_repository_commits`

Required logical fields:

| Field | Meaning |
| --- | --- |
| `id` | Deterministic commit id |
| `workspaceId` | Workspace owner |
| `parentCommitId` | Previous active commit for linear history |
| `commitNumber` | Monotonic workspace commit number |
| `trigger` | source_merge, user_correction, pattern_disable, restore, no_change |
| `commitHash` | Deterministic hash of canonical commit input |
| `sourceManifest` | Source/correction/restore/no-change manifest |
| `pipelineManifest` | Parser/window/extractor/aggregation policy versions |
| `affectedPersonIds` | Persons changed or carried forward |
| `snapshotRefs` | Person to snapshot ids for this commit |
| `changeSummary` | Auditable change summary |
| `createdAt` | Commit creation time, not part of reproducibility hash |

Constraints:

- Primary key `id`.
- Unique `(workspaceId, commitNumber)`.
- Unique `(workspaceId, commitHash)`.
- Parent commit, when present, belongs to the same workspace.

### `persona_snapshots`

Required logical fields:

| Field | Meaning |
| --- | --- |
| `id` | Deterministic snapshot id |
| `workspaceId` | Workspace owner |
| `commitId` | Owning commit |
| `personId` | Person represented |
| `coreProfile` | Core read model block |
| `dialogueProfile` | Dialogue read model block |
| `decisionProfile` | Decision read model block |
| `relationshipMemories` | Relationship read model block |
| `topicMemories` | Topic read model block |
| `evidenceGaps` | Snapshot-scoped evidence gaps |
| `dynamicContext` | Empty or omitted in P0 |
| `generatedAt` | Snapshot generation time, not part of commit hash |

Constraints:

- Primary key `id`.
- Unique `(workspaceId, commitId, personId)`.
- Commit id must reference a commit in the same workspace.

### `persona_documents`

Required logical fields:

| Field | Meaning |
| --- | --- |
| `id` | Stable document id |
| `workspaceId` | Workspace owner |
| `personId` | Person represented |
| `personaCommitId` | Commit pinned by this document |
| `commitNumber` | Commit number copied for display/search |
| profile blocks | Same logical five-domain blocks as PersonaSnapshot |
| `evidenceGaps` | Document-visible evidence gaps |
| `dynamicContext` | Empty or omitted in P0 |
| `generatedAt` | Document generation time |

Constraints:

- Unique `(workspaceId, personaCommitId, personId)`.
- Persona commit id must reference commit in same workspace.
- Document must match a snapshot for the same workspace/commit/person.

### `persona_heads`

Required logical fields:

| Field | Meaning |
| --- | --- |
| `workspaceId` | Primary key |
| `activeCommitId` | Current active commit id |
| `activeCommitNumber` | Current active commit number |
| `updatedAt` | Last head movement time |

Constraints:

- One row per workspace.
- Active commit must exist in same workspace when set.

## Repository Interface Contract

Required methods:

- `saveCommitAtomic(input)`
- `getHead(workspaceId)`
- `getCommit(workspaceId, commitId)`
- `listCommits(workspaceId)`
- `getSnapshot(workspaceId, commitId, personId)`
- `listSnapshotsForCommit(workspaceId, commitId)`
- `getDocument(workspaceId, personId, personaCommitId)`
- `getActiveDocument(workspaceId, personId)`
- `restoreCommitSeed(workspaceId, targetCommitId)`

`saveCommitAtomic(input)` returns:

```text
{
  commit,
  snapshots,
  documents,
  head,
  idempotentReplay,
  auditSummary
}
```

Rules:

- All writes run inside one Postgres transaction.
- Repository is responsible for checking current head/parent compatibility.
- Repository allocates or verifies the next commit number from durable state.
- Repository creates or updates PersonaHead only after commit, snapshots, and
  documents are inserted.
- Repository maps persistence errors to stable domain/API error codes.

## Transaction Isolation And Race Handling

Rules:

- Concurrent commits for the same workspace must not produce the same
  commitNumber.
- Recommended local strategy is transaction plus unique constraints and retry
  on serialization/deadlock/unique race.
- `head_conflict` is returned when the caller expected a parent that is no
  longer active and the command is not an idempotent replay.
- Tests must prove monotonic numbers and unchanged head after rollback.

## Immutable History Rules

- Existing commit rows are never updated.
- Existing snapshot rows are never updated.
- Existing PersonaDocument rows are never updated.
- Existing EvidenceRef and ObservationRecord rows are not updated by this
  repository.
- Restore writes new rows and may only move PersonaHead to the new restore
  commit after transaction success.

## Migration Smoke Requirements

The migration smoke test must verify:

- all four commit/read-model tables exist;
- primary and unique constraints are present or behaviorally enforced;
- inserting a commit with duplicate workspace commit number fails;
- document lookup by `workspaceId + personaCommitId + personId` is indexed or
  constrained for stable reads.
