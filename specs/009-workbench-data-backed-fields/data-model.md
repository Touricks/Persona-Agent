# Data Model: Workbench Data-Backed Fields

## Field Governance Matrix

| Current manual field or payload | Owning PRD v8 module | Formal UI treatment |
|---|---|---|
| `workspaceId` | Workspace context | selected workspace context; not arbitrary formal text |
| `personId` | Identity / Person catalog | route or selector from people list; read-only after selection |
| `sourceDocumentId` | SourceDocument | selector from imported sources or readiness state |
| `sourceHash` | SourceDocument raw text hash | read-only source detail |
| `sourceSpeakerLabel` | SourceSpeaker derived from import | selector/list from import output |
| `SpeakerPersonBinding` | Identity binding module | action state; no raw binding DTO editing |
| `timelineMessages` | CanonicalTimelineMessage | read-only timeline preview; backend supplies to builders |
| `messageText` | CanonicalTimelineMessage or correction ingestion | formal memory uses ingestion/correction module; not profile form text |
| `identityStatement` | IdentityFact generated from EvidenceRef | read-only derived profile state; user correction enters ingestion path |
| `claim` | CandidateObservation | provider/test-only candidate state; not formal input |
| `quote` | EvidenceRef validated quote | read-only evidence trace; not formal input |
| `sourceMessageId` | CanonicalTimelineMessage source id | read-only trace detail |
| `evidenceRefId` | EvidenceRef | read-only trace/detail id |
| `EvidenceWindow` | Reflection window builder | backend generated and stored |
| `ProviderTrace` | Provider/orchestration | backend generated and audited |
| `ObservationRecord` | Critic/storage | backend generated after validation |
| `PersonEvidenceIndex` | Storage/indexing | backend generated after validation |
| `trigger` | Commit service policy | backend action reason; limited service action if exposed |
| `pipelineManifest` | Commit service | backend assembled from parser/window/schema/aggregation versions |
| `snapshotSeeds` | Aggregation/snapshot builder | backend assembled from stored observations and patterns |
| `createdAt` | service clock | backend timestamp |
| `personaCommitId` | PersonaHead / Version History | backend-provided active or version selector |
| `requestedMode` | Answer policy | not a formal input; result mode only |
| `question` | Answer request | the only formal free custom business text input |

## WorkbenchReadiness

Represents the data-backed state needed to render a formal persona workbench.

Fields:

- `workspaceId`: active workspace id.
- `personId`: selected person id.
- `editableFields`: array that must contain only `question` for formal answer workbench.
- `blockers`: ordered list of missing or invalid prerequisites.
- `sourceDocuments`: available source options with import quality summary.
- `bindingSummary`: source speaker binding completion and unresolved speaker labels.
- `analysisLenses`: selectable analysis lenses for the person.
- `evidencePipeline`: evidence window, provider trace, validation, observation, and index readiness.
- `personaHead`: active head if present.
- `versions`: backend-provided `PersonaVersionOption` values.
- `activeDocument`: active PersonaDocument availability summary.
- `answerDefaults`: answer policy version and selected commit strategy.

Validation rules:

- Formal answer readiness must expose no editable fields other than `question`.
- `versions` must only include commits available from PersonaRepository.
- If no active document exists, answer submission is blocked.

## WorkbenchFieldBinding

Represents a testable mapping between UI field and owning module.

Fields:

- `fieldName`: stable UI or contract field name.
- `ownerModule`: PRD v8 module name such as `SourceDocument`, `EvidenceRef`, or `PersonaRepositoryCommit`.
- `routeScope`: `formal_profile`, `formal_answer`, `binding_module`, `import_module`, or `test_audit`.
- `treatment`: `editable_free_text`, `selector`, `read_only`, `hidden_service_state`, `action`, or `test_only`.
- `suppliedBy`: API route, repository, route param, or local context source.

Validation rules:

- `editable_free_text` is allowed only for `question` in `formal_answer`.
- `test_only` fields must not be imported by formal workbench routes.

## PersonaVersionOption

Represents a commit option shown in Version History or answer commit selector.

Fields:

- `personaCommitId`
- `commitNumber`
- `trigger`
- `createdAt`
- `isActiveHead`
- `hasPersonaDocument`
- `sourceDocumentIds`
- `summaryLabel`

Validation rules:

- Only options with `hasPersonaDocument=true` may be selected for formal answer submission.
- If `isActiveHead=true`, the option must match PersonaHead.activeCommitId.

## WorkbenchEvidenceTrace

Read-only trace view assembled from stored evidence modules.

Fields:

- `personaCommitId`
- `personId`
- `observationRecords`
- `evidenceRefs`
- `evidenceWindows`
- `providerTraces`
- `timelineMessages`
- `sourceDocuments`

Validation rules:

- Every EvidenceRef must point to a stored source document and canonical message.
- Quote text is displayed from EvidenceRef and cannot be edited in formal UI.

## WorkbenchQuestionInput

The sole formal free custom input.

Fields:

- `question`
- `selectedCommitStrategy`: `active_head` or `version_history`
- `selectedPersonaCommitId`: optional id from `PersonaVersionOption`

Validation rules:

- `question` must be non-empty after trimming.
- `selectedPersonaCommitId`, when present, must match a backend-provided version option.
- Formal submission must not include `requestedMode`.

## TestAuditFixture

Manual fixture payload used only by `/test` or developer-audit routes.

Fields:

- `fixtureKind`: `timeline`, `binding`, `provider_output`, `candidate_observation`, `commit_request`, or `evidence_trace`.
- `payload`
- `createdAt`

Validation rules:

- Test audit fixtures cannot create formal PersonaHead movement unless they pass through the same critic/storage/commit services as normal data-backed flows.
- Formal workbench code must not import test fixture builders.
