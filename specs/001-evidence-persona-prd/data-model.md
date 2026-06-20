# Data Model: Judgment Transfer Console MVP

## Entity Overview

```text
PersonaWorkspace
  -> SourceDocument
  -> CanonicalTimelineMessage
  -> SpeakerBinding
  -> EvidenceSpan
  -> AttitudeCard
  -> TransferQuestion
  -> TransferAnswer
  -> FeedbackEvent
  -> CorrectionGuidance
  -> MemoryDocument
  -> MemoryDocumentVersion
  -> MemoryEntry
  -> MemoryPatchApplication
  -> EvidenceGap
```

## PersonaWorkspace

Represents a private learning space for one target learning object.

Fields:

- `id`
- `displayName`
- `primaryLanguage`
- `selfOrientation`
- `targetOrientation`
- `orientationNotes`
- `orientationAssumptionLabel`
- `workflowStatus`
- `createdAt`
- `updatedAt`

Validation:

- `displayName` is required.
- Orientation fields are optional and must be labeled as user-provided
  assumptions.
- `workflowStatus` must be one of the contract statuses in `contracts/api-contracts.md`.

Relationships:

- Has many source documents.
- Has many speaker bindings, cards, questions, answers, feedback events,
  corrections, memory documents, memory entries, and gaps.

## SourceDocument

Represents uploaded transcript metadata and immutable source material reference.

Fields:

- `id`
- `workspaceId`
- `fileName`
- `sourceKind` (`wechat_txt`, `feishu_txt`, `meeting_txt`, `unknown_txt`)
- `rawTextRef`
- `contentHash`
- `uploadStatus`
- `parseStatus`
- `createdAt`

Validation:

- P0 accepts `.txt` input.
- Raw source material must not be rewritten by correction guidance.
- Failed uploads must produce user-visible error state.

Relationships:

- Belongs to persona workspace.
- Has many canonical timeline messages and evidence spans.

## CanonicalTimelineMessage

Represents a speaker-neutral normalized message.

Fields:

- `id`
- `sourceDocumentId`
- `sequenceIndex`
- `sourceSpeakerLabel`
- `sourceText`
- `timestamp`
- `sourceStartOffset`
- `sourceEndOffset`
- `parseConfidence`
- `parseWarnings`

Validation:

- `sequenceIndex`, `sourceSpeakerLabel`, and `sourceText` are required.
- `sequenceIndex` preserves source order.
- Must not include `ideal_role`, `user`, or `others`.

Relationships:

- Belongs to source document.
- Can support one or more evidence spans.

## SpeakerBinding

Represents user-confirmed mapping from source speaker to product role.

Fields:

- `id`
- `workspaceId`
- `sourceSpeakerLabel`
- `role` (`ideal_role`, `user`, `others`)
- `displayLabel`
- `confirmedByUser`
- `createdAt`
- `updatedAt`

Validation:

- Transfer answering requires at least one `ideal_role` and one `user` binding.
- Bindings can be revised, but revisions must invalidate or re-check affected
  cards and answers.

Relationships:

- Belongs to persona workspace.
- Filters evidence for card extraction and answer generation.

## EvidenceSpan

Represents a minimal citeable unit derived from source material.

Fields:

- `id`
- `workspaceId`
- `sourceDocumentId`
- `timelineMessageIds`
- `sourceSpeakerLabel`
- `boundRole`
- `quote`
- `sourceStartOffset`
- `sourceEndOffset`
- `supportKind` (`direct_expression`, `inferred_pattern`, `context`)
- `confidence`
- `createdAt`

Validation:

- Must reference immutable source material.
- Must not be fabricated by LLM output.
- `boundRole` can only be attached after speaker binding.

Relationships:

- Supports attitude cards and transfer answer citations.

## AttitudeCard

Represents a reviewable derived pattern.

Fields:

- `id`
- `workspaceId`
- `title`
- `claim`
- `category` (`stance`, `value_preference`, `tradeoff`, `decision_style`,
  `task_preference`, `communication_preference`)
- `supportKind`
- `evidenceSpanIds`
- `confidence`
- `reviewStatus` (`proposed`, `accepted`, `edited`, `disabled`, `deferred`)
- `userEditedClaim`
- `createdAt`
- `updatedAt`

Validation:

- Proposed cards require at least one evidence span.
- Disabled cards must not be used in transfer answers.
- Edited cards still require evidence support.

Relationships:

- Belongs to persona workspace.
- References evidence spans.
- Can be cited by transfer answers.

## TransferQuestion

Represents the user's new problem or similar current question.

Fields:

- `id`
- `workspaceId`
- `questionText`
- `createdAt`
- `answerStatus`

Validation:

- Requires binding completion before answer generation.
- Can be answered only with reviewed usable cards or result in evidence gap.

Relationships:

- Has zero or one transfer answer.
- Can produce one evidence gap.

## TransferAnswer

Represents a bounded answer to a transfer question.

Fields:

- `id`
- `workspaceId`
- `questionId`
- `answerMode` (`direct`, `applied`, `bounded`, `no_answer`)
- `summary`
- `directEvidence`
- `appliedGuidance`
- `boundaries`
- `usedCardIds`
- `citedEvidenceSpanIds`
- `providerTraceRef`
- `createdAt`

Validation:

- Must include answer mode.
- Supported claims should cite relevant cards or evidence spans.
- `no_answer` is a successful safe output, not a generic failure.

Relationships:

- Belongs to transfer question.
- References attitude cards and evidence spans.
- Can receive feedback events and correction guidance.

## FeedbackEvent

Represents a user-submitted dislike feedback event on a transfer answer.

Fields:

- `id`
- `workspaceId`
- `answerId`
- `feedbackType` (`incorrect_or_incomplete`, `not_what_asked_for`,
  `slow_or_buggy`, `style_or_tone`, `safety_or_legal`, `other`)
- `userDetails`
- `answerContextSnapshot`
- `usedCardIds`
- `citedEvidenceSpanIds`
- `createdAt`

Validation:

- Must reference an existing transfer answer.
- Optional user details may be empty, but feedback type is required.
- Must snapshot answer context so future guidance is auditable even if later
  answer rendering changes.

Relationships:

- Belongs to workspace and transfer answer.
- Can produce correction guidance.
- Can source memory entries.

## CorrectionGuidance

Represents structured guidance from user correction.

Fields:

- `id`
- `workspaceId`
- `answerId`
- `feedbackEventId`
- `correctionKind` (`wrong_evidence`, `wrong_role`, `wrong_pattern`,
  `too_certain`, `tone_or_boundary`, `other`)
- `userNote`
- `structuredGuidance`
- `status` (`active`, `revoked`)
- `createdAt`
- `updatedAt`

Validation:

- Must not rewrite source documents.
- Active guidance should influence later related answers.
- Revoked guidance should not influence later answers.
- Must retain the originating feedback event when created from dislike feedback.

Relationships:

- Belongs to workspace.
- May reference answer, feedback event, card, evidence span, or speaker binding.
- Can source memory entries.

## MemoryDocument

Represents the current long-term memory document for a workspace.

Fields:

- `id`
- `workspaceId`
- `currentVersionId`
- `status` (`active`, `rebuilding`, `failed`)
- `createdAt`
- `updatedAt`

Validation:

- Must be derived from persisted product records, not provider style output.
- Must not replace source evidence, correction guidance, or attitude cards as
  durable facts.

Relationships:

- Belongs to workspace.
- Has many memory document versions.
- Has many memory entries through the current version.

## MemoryDocumentVersion

Represents an immutable rendered version of a Memory Document.

Fields:

- `id`
- `memoryDocumentId`
- `workspaceId`
- `versionNumber`
- `markdownBody`
- `sourcePatchApplicationId`
- `createdAt`

Validation:

- Versions are append-only.
- `markdownBody` is a rendered audit artifact from structured entries.
- Must not include active entries without source references.

Relationships:

- Belongs to memory document.
- Contains many memory entries.

## MemoryEntry

Represents a source-linked long-term memory item inside a Memory Document.

Fields:

- `id`
- `workspaceId`
- `memoryDocumentVersionId`
- `kind` (`judgment_pattern`, `communication_preference`, `correction`,
  `boundary`, `evidence_gap`, `reference`)
- `title`
- `body`
- `status` (`active`, `revoked`, `superseded`)
- `confidence`
- `sourceAttitudeCardIds`
- `sourceEvidenceSpanIds`
- `sourceFeedbackEventIds`
- `sourceCorrectionGuidanceIds`
- `sourceEvidenceGapIds`
- `embeddingText`
- `graphHints`
- `createdAt`
- `updatedAt`

Validation:

- Active entries require at least one source reference.
- Revoked and superseded entries must not influence future answers.
- Evidence gaps may be remembered as gaps or boundaries, never as persona facts.
- `embeddingText` is required for future vector indexing.
- `graphHints` is optional and must be treated as future projection metadata.

Relationships:

- Belongs to workspace and memory document version.
- References cards, evidence spans, feedback events, correction guidance, or
  evidence gaps.

## MemoryPatchApplication

Represents validation and application of an LLM-generated Memory Patch.

Fields:

- `id`
- `workspaceId`
- `inputRecordRefs`
- `rawPatchRef`
- `validationStatus` (`valid`, `invalid`)
- `validationErrors`
- `appliedVersionId`
- `providerTraceRef`
- `createdAt`

Validation:

- LLM output must be validated before any Memory Document version is created.
- Invalid patches are persisted for audit but do not change active memory.
- The worker must call the P0 no-op MemoryIndexer after a valid version is
  applied.

Relationships:

- Belongs to workspace.
- May create one memory document version.
- References source records used to build the memory write input.

## EvidenceGap

Represents a question or topic that cannot be safely answered.

Fields:

- `id`
- `workspaceId`
- `questionId`
- `gapText`
- `relatedTopic`
- `status` (`open`, `merged`, `resolved`)
- `createdAt`

Validation:

- Must not become an attitude card or persona fact.
- Similar gaps may be aggregated.

Relationships:

- Belongs to transfer question and workspace.

## State Transitions

Workspace flow:

```text
workspace_draft
-> source_uploaded
-> timeline_normalizing
-> timeline_ready
-> binding_required
-> binding_complete
-> cards_extracting
-> cards_review_required
-> answer_ready
-> answer_generating
-> answer_complete
-> correction_available
-> memory_updating
-> memory_ready
```

Failure states:

```text
upload_failed
timeline_failed
cards_failed
answer_failed
evidence_gap_recorded
memory_failed
```
