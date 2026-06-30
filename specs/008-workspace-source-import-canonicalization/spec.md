# Feature Specification: Workspace, Source Import, and Canonicalization

**Feature Branch**: `008-workspace-source-import-canonicalization`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 8: implement workspace, source import, and canonicalization from `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` and `docs/persona_memory_v10/architecture/02-persistence-postgres.md`.

## User Scenarios & Testing

### User Story 1 - Create a Workspace (Priority: P1)

API consumers can create a workspace that becomes the tenant and purge boundary for imported sources.

**Why this priority**: Source import rows require a valid workspace and every later role/profile/chat table is workspace-scoped.

**Independent Test**: API injection test creates a workspace through Fastify and verifies the row exists through the repository.

**Acceptance Scenarios**:

1. **Given** a workspace display name, **When** `POST /api/workspaces` is called, **Then** a workspace id and timestamps are returned.
2. **Given** duplicate create attempts with different ids, **When** rows are queried, **Then** workspace state remains durable in Postgres.

---

### User Story 2 - Import a Feishu Transcript Source (Priority: P1)

API consumers can upload a Feishu `.txt` transcript for a workspace and receive source metadata, speaker counts, canonical message counts, and an import quality report.

**Why this priority**: Profile Build starts from accepted conversation sources, and the v10 product explicitly supports Feishu `.txt`.

**Independent Test**: API injection test imports `docs/reference/input_example/feishu_input.txt`, then verifies source document, source speakers, canonical messages, quality report, and raw artifact reference.

**Acceptance Scenarios**:

1. **Given** a workspace and Feishu transcript text, **When** `POST /api/workspaces/:workspaceId/sources` is called, **Then** raw text is stored through `ArtifactStore` and source metadata stores the resulting storage URI.
2. **Given** Feishu speaker turns, **When** the normalizer runs, **Then** source speakers and canonical messages are persisted with stable order and source message ids.
3. **Given** parser warnings or metadata, **When** import completes, **Then** `import_quality_reports` stores a report for Trace Console.

---

### User Story 3 - Import Canonical JSONL (Priority: P2)

API consumers can upload canonical JSONL messages for a workspace using the same durable source/canonical-message boundary.

**Why this priority**: PRD v10 allows canonical JSONL as a source format in addition to Feishu text.

**Independent Test**: Parser tests normalize canonical JSONL with speaker and text fields into canonical messages.

**Acceptance Scenarios**:

1. **Given** newline-delimited canonical message JSON, **When** the normalizer runs, **Then** it returns canonical messages and speaker summaries.
2. **Given** malformed JSONL or missing speaker/text fields, **When** the normalizer runs, **Then** it returns an import quality failure instead of writing partial product state.

### Edge Cases

- Provider-backed extraction is not executed in this slice; provider keys are inspected but endpoint health is not required.
- Source import is synchronous in this slice. Long-running profile build remains a later worker-owned flow.
- Raw source bytes are object-store artifacts; DB metadata remains authoritative.
- Browser manual DTO construction and `/test` routes remain forbidden.
- Parser failures must not create partial source/canonical DB rows.

## Requirements

### Functional Requirements

- **FR-001**: API MUST expose `POST /api/workspaces` to create workspace rows.
- **FR-002**: API MUST expose `POST /api/workspaces/:workspaceId/sources` for uploaded conversation and canonical JSONL imports.
- **FR-003**: Source import MUST store raw upload bytes through `ArtifactStore` before persisting source metadata.
- **FR-004**: Source import MUST persist `source_documents`, `source_speakers`, `canonical_conversation_messages`, and `import_quality_reports` in one Postgres transaction after successful parse.
- **FR-005**: Feishu `.txt` parsing MUST produce ordered canonical messages from speaker turn blocks in `docs/reference/input_example/feishu_input.txt`.
- **FR-006**: Canonical JSONL parsing MUST validate speaker/text fields and reject malformed lines.
- **FR-007**: Import quality MUST include format, message count, speaker count, warnings, and failure reason when rejected.
- **FR-008**: Import APIs MUST use Zod route parsing and typed/redacted errors.
- **FR-009**: No `/test` route, manual DTO builder, provider call, or profile-memory write may be introduced by this slice.
- **FR-010**: Touched module README files MUST list current files, business logic, dependencies, and consumers.

### Key Entities

- **WorkspaceRecord**: Durable workspace tenant boundary.
- **ConversationSourceImportRequest**: Backend-owned API request containing source kind, format, filename, raw text, and retention policy.
- **CanonicalConversationMessageInput**: Normalized message row before DB insert.
- **SourceSpeakerSummary**: Per-source speaker label summary with sample text and message count.
- **ImportQualityReport**: Parser/import trace report persisted for Trace Console.
- **ImportedConversationSource**: API response and repository result summarizing source rows, speaker count, message count, storage URI, and quality report.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Feishu parser tests prove the reference input normalizes into multiple speakers and ordered canonical messages.
- **SC-002**: API integration tests prove workspace create and source import persist DB rows and write a local artifact.
- **SC-003**: `pnpm api:check`, `pnpm db:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-004**: Scans show no `/test`, no manual DTO builder, no provider execution, and no disallowed implementation markers in touched implementation files.

## Assumptions

- Source import can run synchronously for Task 8 because profile build execution is deferred.
- Existing Task 3 DB tables satisfy the required source/canonical/import-quality schema.
- Later role binding and profile build slices will consume the source rows written here.
