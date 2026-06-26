# API Contracts: Evidence-Grounded Persona Memory

## Contract Style

HTTP JSON contracts exposed by `apps/api`. All shared request and response
shapes must be backed by `packages/contracts` Zod schemas before implementation.

## Phase 1: Import And Source Evidence

### `POST /api/workspaces`

Creates a workspace.

Response: `{ workspaceId }`

### `POST /api/workspaces/{workspaceId}/sources`

Accepts Feishu `.txt`, JSONL, or system correction JSONL input. Feishu and
provider references must follow `docs/reference/`.

Response: `SourceDocument`

Failure cases:
- invalid format
- invalid JSONL line
- provider configuration requested but unavailable

### `GET /api/workspaces/{workspaceId}/sources/{sourceDocumentId}/import-quality`

Returns parser quality, speaker labels, timestamp coverage, duplicate count,
reply resolution warnings, and canonical message summary.

Response: `ImportQualityReport`

### `GET /api/workspaces/{workspaceId}/sources/{sourceDocumentId}/timeline`

Returns `CanonicalTimelineMessage[]` for staged or merged sources.

## Phase 2: Person Registry, Binding, Lens, Corrections

### `GET /api/workspaces/{workspaceId}/people`

Returns `PersonEntity[]`.

### `POST /api/workspaces/{workspaceId}/people`

Creates a `PersonEntity`.

### `GET /api/workspaces/{workspaceId}/sources/{sourceDocumentId}/speaker-bindings`

Returns current speaker binding suggestions and confirmed bindings.

### `POST /api/workspaces/{workspaceId}/speaker-bindings`

Creates or updates a `SpeakerPersonBinding`.

Request fields:
- `sourceDocumentId`
- `sourceSpeakerId`
- `action`: `bind_existing`, `create_new`, `unknown`, or `ignore`
- `personId` when applicable
- `confirmationMessage` when user confirmation must become canonical evidence

### `POST /api/workspaces/{workspaceId}/analysis-lenses`

Creates an `AnalysisLens` role selection.

### `POST /api/workspaces/{workspaceId}/corrections`

Stores user correction as canonical conversation evidence before downstream
pipeline execution.

## Phase 3-5: Extraction, Validation, And CoreProfile

### `POST /api/workspaces/{workspaceId}/evidence-windows/build`

Builds deterministic EvidenceWindows for a source, lens, and policy version.

### `GET /api/workspaces/{workspaceId}/evidence-windows/{windowId}`

Returns window membership and build reasons.

### `POST /api/workspaces/{workspaceId}/window-extractions`

Starts provider-backed extraction for one window, target person, and domain.
Implementation must block if required provider configuration is unavailable.

### `GET /api/workspaces/{workspaceId}/provider-traces/{traceId}`

Returns raw provider output and validation status for `/test` audit.

### `POST /api/workspaces/{workspaceId}/observations/validate`

Runs schema, numeric, quote, window, identity, and domain-boundary validation.

Response:
- created `EvidenceRef[]`
- created `ObservationRecord[]`
- rejected candidates with reasons

## Phase 6-8: Aggregation, Commit, PersonaDocument

### `POST /api/workspaces/{workspaceId}/aggregation-runs`

Aggregates validated observations into CoreProfile and non-core patterns.

### `POST /api/workspaces/{workspaceId}/persona-commits`

Creates a source merge, correction, pattern disable, restore, or no-change
commit. PersonaHead moves only if all snapshots are persisted.

### `GET /api/workspaces/{workspaceId}/persona-head`

Returns active PersonaHead.

### `GET /api/workspaces/{workspaceId}/persona-commits`

Returns linear version history.

### `POST /api/workspaces/{workspaceId}/persona-commits/{commitId}/restore`

Creates a new restore commit that restores the target commit content.

### `GET /api/workspaces/{workspaceId}/people/{personId}/persona-document`

Query parameters:
- `personaCommitId`: optional, defaults to active head.

Returns `PersonaDocument`.

## Phase 9: UI And Audit

### `GET /api/workspaces/{workspaceId}/audit/import`

Returns import and parser audit trace.

### `GET /api/workspaces/{workspaceId}/audit/evidence`

Returns provider, validation, EvidenceRef, ObservationRecord, and index audit
trace.

### `GET /api/workspaces/{workspaceId}/audit/commit`

Returns commit manifest, snapshot refs, head movement, and reproducibility
metadata.

## Phase 10: Persona-Grounded Answer

### `POST /api/workspaces/{workspaceId}/persona-answers`

Request fields:
- `personId`
- `personaCommitId`
- `question`
- `answerPolicyVersion`

Response: `PersonaAnswer` with mode `direct`, `applied`, `bounded`, or
`no_answer`.

### `GET /api/workspaces/{workspaceId}/persona-answers/{answerId}`

Returns answer and trace.

## P0 Boundary Responses

Requests for selective source replay, branch, rebase, cherry-pick, history
rewrite, DynamicContext, or DerivedPersonalityView must return a clear P1/P2
boundary response rather than silently doing partial work.
