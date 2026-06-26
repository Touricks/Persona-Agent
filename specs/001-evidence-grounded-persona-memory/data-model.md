# Data Model: Evidence-Grounded Persona Memory Roadmap

## Model Groups

| Layer | Entities | Purpose |
| --- | --- | --- |
| Source Layer | SourceDocument, CanonicalInputMessage, CanonicalTimelineMessage | Convert user input into traceable conversation evidence. |
| Identity Layer | PersonEntity, SpeakerPersonBinding, AnalysisLens | Separate stable person identity from per-run analysis roles. |
| Reflection Layer | EvidenceWindow, CandidateObservation | Produce local provider proposals from deterministic context windows. |
| Evidence Layer | EvidenceRef, ObservationRecord, PersonEvidenceIndex | Persist only validated evidence and person-owned observations. |
| Persona Layer | IdentityFact, CoreValuePattern, AggregatedPersonaPattern, CoreProfile, PersonaSnapshot, PersonaDocument | Build five-domain persona read models from validated observations. |
| Version Layer | PersonaRepositoryCommit, PersonaHead | Provide immutable snapshot commits and active head selection. |
| Answer Layer | PersonaAnswer, AnswerTrace, EvidenceGap | Answer questions with commit-pinned evidence boundaries. |
| Governance Layer | NumericContentGuardPolicy, ProviderContractPolicy, WindowBuildPolicy | Enforce non-negotiable extraction, numeric, and reproducibility rules. |

## Source Layer

### SourceDocument

Fields: `id`, `workspaceId`, `filename`, `importFormat`, `rawTextHash`,
`createdAt`, `language`, `parseStatus`, `mergeStatus`, `mergedCommitId`.

Relationships:
- Owns many CanonicalTimelineMessages.
- May contribute to one or more PersonaRepositoryCommits after merge.

Validation:
- `importFormat` is `feishu_txt`, `jsonl`, or `system_correction_jsonl`.
- `parseStatus` is `pending`, `parsed`, `warning`, or `failed`.
- `mergeStatus` is `staged`, `merged`, `failed`, or `discarded`.

State transitions:
- `pending -> parsed|warning|failed`
- `staged -> merged|failed|discarded`

### CanonicalInputMessage

Fields: `message_id`, `timestamp`, `speaker`, `text`, `reply_to`.

Validation:
- Each accepted JSONL line must pass schema validation.
- User correction input uses this same shape.
- Timestamps use `ISODateTimeString`.

### CanonicalTimelineMessage

Fields: `id`, `sourceDocumentId`, `sourceMessageId`, `orderIndex`,
`timestamp`, `sourceSpeakerLabel`, `text`, `replyTo`, `sourceSpan`,
`parserQuality`, `threadId`, `messageType`.

Validation:
- Message ids are stable for repeated import of the same source.
- Parser cannot semantically guess reply links. Unknown reply links become
  warnings rather than fabricated edges.

## Identity Layer

### PersonEntity

Fields: `id`, `workspaceId`, `displayName`, `aliases`, `personType`,
`createdAt`, `updatedAt`.

Relationships:
- Referenced by bindings, lens roles, observations, snapshots, documents, and
  answers.

Validation:
- Alias suggestion is advisory only. P0 does not auto-merge people.

### SpeakerPersonBinding

Fields: `id`, `workspaceId`, `sourceDocumentId`, `sourceSpeakerId`,
`sourceSpeakerLabel`, `personId`, `action`, `status`, `confirmedByUser`,
`confirmationEvidenceRefIds`, `confirmedAt`.

Validation:
- `action` is `bind_existing`, `create_new`, `unknown`, or `ignore`.
- Formal persona memory cannot be generated for unconfirmed speakers.

State transitions:
- `suggested -> confirmed|rejected`

### AnalysisLens

Fields: `id`, `workspaceId`, `role`, `personId`, `createdAt`.

Validation:
- `role` is `perspective`, `target`, `context`, or `excluded`.
- Lens role does not alter stable PersonEntity identity.

## Reflection Layer

### EvidenceWindow

Fields: `id`, `workspaceId`, `sourceDocumentId`, `messageIds`,
`buildReasons`, `overlapGroupId`, `createdAt`, `policyVersion`.

Validation:
- Same timeline plus WindowBuildPolicy must generate identical windows.
- Build reasons include reply graph, time gap, speaker change, max messages,
  max tokens, and overlap.

### CandidateObservation

Fields: `claim`, `evidence`, `counterEvidence`, `scopeHints`.

Validation:
- Provider output must use fixed domain schemas.
- Forbidden fields include `confidence`, `stability`, `timeScope`,
  `dimension`, `subjectPersonId`, `status`, and model-generated ids.
- CandidateObservation is not consumed by PersonaDocument or Answer directly.

## Evidence Layer

### EvidenceRef

Fields: `id`, `workspaceId`, `sourceDocumentId`, `messageId`, `quote`,
`sourceSpan`, `dedupeKey`, `createdAt`.

Validation:
- Quote must match the canonical message exactly or through allowed whitespace
  normalization.
- Window-outside message references are rejected.

### ObservationRecord

Fields: `id`, `workspaceId`, `personId`, `domain`, `patternKey`, `windowId`,
`claim`, `evidenceRefIds`, `counterEvidenceRefIds`, `scope`, `createdAt`,
`validationStatus`, `rejectionReason`.

Validation:
- Created only after schema, numeric, quote, window membership, identity, and
  domain-boundary checks pass.

### PersonEvidenceIndex

Fields: `id`, `workspaceId`, `personId`, `observationRecordId`, `domain`,
`patternKey`, `evidenceRole`, `dedupeKey`, `createdAt`.

Validation:
- Dedupe keys prevent overlapped windows from inflating support counts.
- Evidence roles include supporting, counter, and context.

## Persona Layer

### IdentityFact

Fields: `id`, `personId`, `field`, `value`, `assertionEvidenceRefIds`,
`confirmationEvidenceRefIds`, `rejectedByEvidenceRefIds`, `lifecycle`,
`createdAt`, `updatedAt`.

Validation:
- No `source: user_confirmed` union is allowed.
- User confirmation is represented through canonical messages and EvidenceRefs.

### CoreValuePattern

Fields: `id`, `personId`, `valueKey`, `statement`,
`behavioralImplications`, `tradeoff`, `motivation`, `scope`, `limits`,
`supportingObservationIds`, `counterObservationIds`, `evidenceSummary`,
`lifecycle`.

Validation:
- Single-window value observations cannot become active patterns.
- Motivation and tradeoff cannot be fabricated without evidence.
- Scope is required for single-topic, single-relationship, or single-context
  support.

### AggregatedPersonaPattern

Fields: `id`, `personId`, `domain`, `patternKey`, `statement`, `scope`,
`limits`, `supportingObservationIds`, `counterObservationIds`,
`evidenceSummary`, `lifecycle`.

Validation:
- Domain and pattern keys come from fixed schemas, not free text.

### EvidenceSupportSummary

Fields: `distinctEvidenceCount`, `sourceDocumentCount`,
`supportMessageCount`, `counterEvidenceCount`, `firstObservedAt`,
`lastObservedAt`.

Validation:
- All counts are system computed and reproducible from EvidenceRefs and
  ObservationRecords.

### PersonaSnapshot

Fields: `id`, `workspaceId`, `personId`, `personaCommitId`, `coreProfile`,
`dialoguePatterns`, `decisionPatterns`, `relationshipPatterns`,
`topicPatterns`, `evidenceGapIds`, `generatedAt`.

Validation:
- P0 DynamicContext is empty or absent.
- Snapshot objects are immutable after commit.

### PersonaDocument

Fields: `workspaceId`, `personId`, `personaCommitId`, `snapshot`,
`generatedAt`.

Validation:
- Assembled from a specific commit and person.
- Does not consume CandidateObservation directly.

## Version Layer

### PersonaRepositoryCommit

Fields: `id`, `workspaceId`, `parentCommitId`, `commitNumber`, `trigger`,
`commitHash`, `sourceManifestHash`, `pipelineManifestHash`, `snapshotRefs`,
`changeSummary`, `createdAt`.

Validation:
- Commit numbers are monotonic within a workspace.
- Commit hash is deterministic for the same parent, source manifest, pipeline
  manifest, and snapshot manifest.

### PersonaHead

Fields: `id`, `workspaceId`, `activeCommitId`, `updatedAt`.

Validation:
- PersonaHead updates only after the full commit transaction succeeds.

## Answer Layer

### EvidenceGap

Fields: `id`, `workspaceId`, `personId`, `personaCommitId`, `question`,
`gapType`, `description`, `createdAt`.

Validation:
- Evidence gaps are displayed as boundaries, not model confidence.

### PersonaAnswer / AnswerTrace

Fields: `id`, `workspaceId`, `personId`, `personaCommitId`, `question`,
`mode`, `answer`, `retrievedEvidenceRefIds`, `evidenceGapIds`, `policyVersion`,
`createdAt`.

Validation:
- Every saved answer pins `personaCommitId`.
- Modes are `direct`, `applied`, `bounded`, or `no_answer`.
- Lifecycle must not be translated into probability.

## Deferred P1 Entities

SemanticEpisode, CrossWindowLink, DynamicContext, DerivedPersonalityView, and
SourceReplayPlan are P1-only. P0 modules may reserve explicit `p1/` or
`experimental/` paths but must not treat these entities as required for P0
build/test completion.
