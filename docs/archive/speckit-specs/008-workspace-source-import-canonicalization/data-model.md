# Data Model: Workspace, Source Import, and Canonicalization

## WorkspaceRecord

- `id`: repository-generated workspace id.
- `displayName`: user-provided workspace label.
- `createdAt`: DB timestamp.
- `updatedAt`: DB timestamp.

## ConversationSourceImportRequest

- `sourceKind`: `uploaded_conversation` or `agent_chat_transcript`.
- `sourceFormat`: `feishu_text` or `canonical_jsonl`.
- `filename`: optional upload filename.
- `rawText`: uploaded source text.
- `retentionPolicy`: source retention policy, defaulting to `discard_after_successful_merge`.

## CanonicalConversationMessageInput

- `sourceMessageId`: stable id inside the source document.
- `orderIndex`: zero-based message order.
- `timestamp`: optional source timestamp.
- `sourceSpeakerLabel`: document-local speaker label.
- `text`: normalized message text.
- `replyTo`: canonical reply references, empty for this slice.
- `sourceSpan`: line/source location metadata.
- `parserQuality`: `exact`, `normalized`, or `warning`.
- `messageType`: `human_message`, `system_message`, `attachment_marker`, or `unknown`.

## SourceSpeakerSummary

- `sourceSpeakerLabel`: document-local speaker label.
- `sampleText`: first non-empty sample text.
- `messageCount`: number of canonical messages by that speaker.

## ImportQualityReport

- `format`: parser format.
- `status`: `parsed`, `warning`, or `failed`.
- `messageCount`: canonical message count.
- `speakerCount`: source speaker count.
- `warnings`: parser/import warnings.
- `failureReason`: failure reason for rejected imports.

## ImportedConversationSource

- `sourceDocument`: backend-owned source document DTO.
- `speakerCount`: number of source speakers persisted.
- `canonicalMessageCount`: number of canonical messages persisted.
- `storageUri`: raw artifact storage URI.
- `importQuality`: persisted quality report.

## Boundary Rules

- Parser output is not PersonaDocument memory.
- Source speaker labels remain source-local until Task 9 binding.
- Raw upload bytes live in ArtifactStore; Postgres source metadata and canonical rows remain authoritative.
- Import failure cannot create partial source rows.
- Provider output, profile build runs, PersonaVersionCommit, and PersonaHead are untouched in this slice.
