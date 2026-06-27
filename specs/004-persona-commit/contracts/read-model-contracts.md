# Read Model And Audit Contracts

## Purpose

PersonaDocument, version history, restore UI, and future Answer behavior must
read persisted commit-pinned state. This contract defines read selectors, route
behavior, audit fields, and Answer pinning boundaries for the Persona Commit
slice.

## PersonaDocument Route Contract

Route: `POST /api/workspaces/{workspaceId}/persona-documents/build`

Request behavior:

```text
{
  personId,
  personaCommitId?,
  useActiveHead?
}
```

Success behavior:

```text
{
  personaDocument,
  commit,
  headResolved
}
```

Rules:

- If `personaCommitId` is provided, read that commit's persisted document.
- If `personaCommitId` is absent and `useActiveHead` is true or defaulted, read
  PersonaHead from Postgres, then read the document for active commit.
- Route must not accept arbitrary commit and snapshot DTOs as final read-model
  source.
- Route must not assemble a document from request-local snapshot data when the
  persisted document is missing.

Failure behavior:

| Failure | Error code |
| --- | --- |
| no active head | `persona_head_not_found` |
| commit not found | `invalid_reference` |
| document not found | `persona_document_not_found` |
| DB unavailable | `dependency_unavailable` |

## Historical Read Contract

Rules:

- Reading the same `workspaceId + personId + personaCommitId` at different
  times returns the same PersonaDocument content.
- Moving PersonaHead to a newer commit does not change historical document
  reads.
- Historical reads do not create, update, or delete commit/read-model rows.

Required test:

```text
create commit A
read document A
create commit B and move head
read document A again
assert document A is identical
```

## Answer Commit-Pinning Boundary

This slice does not implement full answer generation, but it preserves the
runtime contract that Answer must consume a persisted PersonaDocument selected
by explicit `personaCommitId` or active head.

Rules:

- Persona-grounded Answer routes must reject or boundary-response when no
  personaCommitId can be resolved.
- Answer must not accept a caller-supplied PersonaDocument JSON blob as final
  truth once commit runtime is implemented.
- Future AnswerTrace rows must pin the resolved personaCommitId.

## Commit Audit Contract

Audit/read route may be `GET /api/workspaces/{workspaceId}/audit`, version
history behavior, or a `/test` helper.

Required commit audit summary:

```text
{
  workspaceId,
  commitId,
  parentCommitId,
  commitNumber,
  commitHash,
  trigger,
  sourceManifest,
  pipelineManifest,
  snapshotRefs,
  changeSummary,
  createdAt
}
```

Rules:

- Audit exposes behavior-level commit fields, not DB column internals.
- Audit includes no raw SQL errors.
- Commit list is ordered by commitNumber ascending or descending by explicit
  route policy.
- No-change commits are visible with trigger `no_change`.

## Restore Read Contract

Restore success response includes:

```text
{
  restoredFromCommitId,
  newCommitId,
  newCommitNumber,
  head,
  documents
}
```

Rules:

- New restore documents are read from persistence.
- Target historical documents remain readable.
- Intermediate commits remain in list/history.

## Required Tests

- Historical document read reproducibility.
- Active-head document resolution.
- Missing active head returns stable error.
- Restore history list includes target, intermediate, and restore commits.
- Answer route or service rejects unpinned document source if touched in this
  slice.
