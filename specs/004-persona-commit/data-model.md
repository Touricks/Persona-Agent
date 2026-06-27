# Data Model: Persona Commit Runtime

## Model Groups

| Layer | Entities | Purpose |
| --- | --- | --- |
| Command Layer | PersonaCommitBuildCommand, PersonaRestoreCommand, PersonaDocumentReadSelector | Validate commit, restore, and read requests |
| Commit Layer | PersonaRepositoryCommit, CommitManifest, CommitHashInput, CommitNumberAllocation | Immutable workspace version history |
| Snapshot Layer | PersonaSnapshot, PersonaSnapshotRef, SnapshotContentHash | Immutable person-level logical snapshots |
| Read Model Layer | PersonaDocument, PersonaDocumentBuildResult | Commit-pinned UI/answer/export read model |
| Head Layer | PersonaHead, HeadMovement | Active workspace commit pointer |
| Repository Layer | SaveCommitAtomicInput, SaveCommitAtomicResult, PersonaRepositoryError | Transaction and repository contract |
| Audit Layer | PersonaCommitAuditSummary, NoChangeCommitSummary | Version history and `/test` visibility |

## Command Layer

### PersonaCommitBuildCommand

Fields: `workspaceId`, `parentCommitId`, `trigger`, `sourceManifest`,
`pipelineManifest`, `snapshotSeeds`, `inputHash`, `requestedAt`,
`correlationId`.

Relationships:

- Consumes verified aggregation snapshot inputs.
- Produces commit, snapshots, documents, and head update through
  `PersonaRepository.saveCommitAtomic`.

Validation:

- `workspaceId` is required.
- `trigger` is one of `source_merge`, `user_correction`, `pattern_disable`,
  `restore`, or `no_change`.
- `sourceManifest` and `pipelineManifest` are required.
- `snapshotSeeds` must contain at least one person unless implementation uses a
  documented no-change snapshot carry-forward policy.
- Route input must not provide authoritative commit number or active head.

### PersonaRestoreCommand

Fields: `workspaceId`, `targetCommitId`, `currentHeadCommitId`,
`restoreReason`, `requestedAt`, `correlationId`.

Relationships:

- Loads target commit and target snapshots from Postgres.
- Produces a new PersonaCommitBuildCommand with trigger `restore`.

Validation:

- Target commit must belong to workspace.
- Target snapshots must satisfy target commit `snapshotRefs`.
- Restore must not delete, update, or relabel target history.

### PersonaDocumentReadSelector

Fields: `workspaceId`, `personId`, `personaCommitId`, `useActiveHead`.

Relationships:

- Resolves to one persisted PersonaDocument.
- If `personaCommitId` is absent, reads PersonaHead from Postgres first.

Validation:

- `personId` and `workspaceId` are required.
- Explicit `personaCommitId` takes precedence over active head.
- Missing document returns a stable not-found/boundary response, not a
  synthesized document.

## Commit Layer

### PersonaRepositoryCommit

Fields: `id`, `workspaceId`, `parentCommitId`, `commitNumber`, `trigger`,
`commitHash`, `sourceManifest`, `pipelineManifest`, `affectedPersonIds`,
`snapshotRefs`, `changeSummary`, `createdAt`.

Relationships:

- Parent is another PersonaRepositoryCommit in the same workspace, except for
  the root commit.
- Owns snapshot refs and PersonaDocument rows for each affected person.
- Is referenced by PersonaHead and future AnswerTrace.

Validation:

- Immutable after insert.
- Unique `(workspaceId, commitNumber)`.
- Unique `(workspaceId, commitHash)` for idempotent replay of the same logical
  commit input.
- `parentCommitId` must be the current active head for normal build unless the
  command is an explicitly validated root or restore command.

### CommitManifest

Fields: `sourceManifest`, `pipelineManifest`, `snapshotRefs`, `inputHash`,
`changeSummary`.

Validation:

- Manifests are stored in commit audit and returned by history/audit behavior.
- Pipeline manifest includes parser, window, extractor schema, and aggregation
  policy versions.
- Source manifest identifies source/correction/restore/no-change inputs.

### CommitHashInput

Fields: `workspaceId`, `parentCommitId`, `commitNumber`, `trigger`,
`sourceManifest`, `pipelineManifest`, `snapshotRefs`, `snapshotContentHash`,
`inputHash`, `changeSummary`.

Validation:

- Canonical JSON sorting is required.
- Volatile timestamps such as `createdAt` and `generatedAt` are excluded.
- Same logical input yields the same commit hash.
- Different parent, source, pipeline, snapshot content, or trigger yields a
  different hash.

### CommitNumberAllocation

Fields: `workspaceId`, `previousCommitNumber`, `nextCommitNumber`,
`allocatedAt`.

Validation:

- Allocation happens inside `saveCommitAtomic`.
- Must be monotonic per workspace.
- Concurrent conflicts are retried or surfaced as `retryable_conflict`.

## Snapshot Layer

### PersonaSnapshot

Fields: `id`, `workspaceId`, `commitId`, `personId`, `coreProfile`,
`dialogueProfile`, `decisionProfile`, `relationshipMemories`,
`topicMemories`, `evidenceGaps`, `dynamicContext`, `generatedAt`.

Relationships:

- Belongs to exactly one PersonaRepositoryCommit.
- Referenced by commit `snapshotRefs`.
- Consumed by PersonaDocument generation and restore.

Validation:

- Immutable after insert.
- Unique `(workspaceId, commitId, personId)`.
- `dynamicContext` is empty or omitted in P0.
- Profile person ids must match snapshot person id.

### PersonaSnapshotRef

Fields: `personId`, `snapshotId`.

Validation:

- Every ref must have a persisted PersonaSnapshot in the same transaction.
- Restore uses target refs to load source snapshots, then writes new snapshot
  refs for the restore commit.

### SnapshotContentHash

Fields: `personId`, `snapshotPayloadHash`.

Validation:

- Built from canonical snapshot seed content before volatile timestamps.
- Used by CommitHashInput to avoid timestamp-driven hash drift.

## Read Model Layer

### PersonaDocument

Fields: `id`, `workspaceId`, `personId`, `personaCommitId`, `commitNumber`,
`coreProfile`, `dialogueProfile`, `decisionProfile`,
`relationshipMemories`, `topicMemories`, `evidenceGaps`, `dynamicContext`,
`generatedAt`.

Relationships:

- Belongs to one commit and one person.
- Read by profile UI, answer retrieval, export, and audit.

Validation:

- Immutable after insert.
- Unique `(workspaceId, personaCommitId, personId)`.
- Must be generated from a persisted snapshot whose commit id matches
  `personaCommitId`.
- Must not directly consume CandidateObservation or provider raw output.

### PersonaDocumentBuildResult

Fields: `personaDocument`, `sourceCommit`, `sourceSnapshot`,
`idempotentReplay`.

Validation:

- Route responses use persisted documents.
- Repeated read/build for the same commit/person returns the persisted document
  or an idempotent replay result.

## Head Layer

### PersonaHead

Fields: `workspaceId`, `activeCommitId`, `activeCommitNumber`, `updatedAt`.

Relationships:

- Points to active PersonaRepositoryCommit.
- Is read by default PersonaDocument and Answer commit selection.

Validation:

- One row per workspace.
- Moves only inside commit transaction.
- Must remain unchanged when commit transaction rolls back.

### HeadMovement

Fields: `workspaceId`, `oldCommitId`, `newCommitId`, `oldCommitNumber`,
`newCommitNumber`, `trigger`, `movedAt`.

Validation:

- Visible in audit/logs after successful finalization.
- `newCommitNumber` must be greater than `oldCommitNumber` for linear P0
  history.

## Repository Layer

### SaveCommitAtomicInput

Fields: `commitCandidate`, `snapshotCandidates`, `documentCandidates`,
`expectedParentCommitId`, `idempotencyKey`.

Validation:

- All candidates are schema-validated before transaction commit.
- Repository verifies parent/head state before updating head.
- Snapshot and document candidates must cover commit `snapshotRefs`.

### SaveCommitAtomicResult

Fields: `commit`, `snapshots`, `documents`, `head`, `idempotentReplay`,
`auditSummary`.

Validation:

- Returned only after transaction commits.
- If `idempotentReplay` is true, no duplicate rows were written.

### PersonaRepositoryError

Values: `dependency_unavailable`, `invalid_reference`, `head_conflict`,
`duplicate_commit`, `retryable_conflict`, `commit_persistence_failed`,
`document_not_found`, `migration_missing`.

Validation:

- `head_conflict` and serialization conflicts are retryable when safe.
- Invalid references are final.

## Audit Layer

### PersonaCommitAuditSummary

Fields: `workspaceId`, `commitId`, `parentCommitId`, `commitHash`,
`commitNumber`, `trigger`, `sourceManifest`, `pipelineManifest`,
`snapshotRefs`, `changeSummary`, `createdAt`.

Validation:

- Must not expose DB column internals or raw SQL errors.
- Used by version history and `/test` commit audit.

### NoChangeCommitSummary

Fields: `commitId`, `sourceManifest`, `pipelineManifest`, `reason`,
`changedPersonIds`, `addedPatternCount`, `disabledPatternCount`,
`changedIdentityFactCount`, `evidenceGapCount`.

Validation:

- `trigger` is `no_change`.
- Zero pattern/identity changes are allowed and explicit.

## Deferred Entities

AnswerTrace, PersonaAnswer, export manifests, purge audit, version semantic diff,
selective source replay, branch/rebase history, and copy-on-write snapshot
optimization are outside this slice. This slice only preserves the commit pin
that future answer/export/governance behavior must consume.
