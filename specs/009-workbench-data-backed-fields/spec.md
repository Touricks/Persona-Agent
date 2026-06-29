# Feature Specification: Workbench Data-Backed Fields

**Feature Identifier**: `009-workbench-data-backed-fields`

**Created**: 2026-06-28

**Status**: Draft

**Input**: User description: "For the current workbench, many fields are custom manual inputs. According to PRD v8, the only free custom field in the formal workbench should be the user's question. Every other field must be backed by a corresponding data module. Analyze the current code and design an improvement plan."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ask From A Data-Backed Persona (Priority: P1)

As a user asking a persona question, I want the formal answer workbench to expose only the question as free text, while workspace, person, commit, evidence, policy, and source context are resolved from existing data modules.

**Why this priority**: This is the smallest user-facing slice that aligns the workbench with PRD v8 section 7 step 23 and section 16.8: answer queries must pin a persona commit, consume PersonaDocument data, and abstain when evidence is insufficient.

**Independent Test**: Can be tested by opening the persona answer workbench for a person with an active PersonaHead and verifying that the only editable business free-text field is "Question"; all other values are read-only, selected from backend-provided options, or hidden service state.

**Acceptance Scenarios**:

1. **Given** a workspace with a person, active PersonaHead, PersonaRepositoryCommit, PersonaDocument, and evidence records, **When** the user opens the answer workbench, **Then** the UI displays the selected workspace, person, active commit or version selector, and evidence readiness from backend state without arbitrary ID text boxes.
2. **Given** multiple commits exist for the person, **When** the user selects a historical version, **Then** the submitted answer request pins the selected `personaCommitId` from Version History and does not allow typing a commit id manually.
3. **Given** the user enters a question and submits, **When** the answer is generated, **Then** the request contains the question plus backend-derived selector metadata only, and the response shows `direct`, `applied`, `bounded`, or `no_answer` as output state rather than user-selected mode.

---

### User Story 2 - Build Persona State Through Modules, Not Browser DTO Assembly (Priority: P2)

As a user preparing a persona profile, I want the workbench to show source, binding, evidence, extraction, validation, aggregation, commit, and document readiness from the PRD v8 data flow instead of asking me to type source hashes, evidence ids, quotes, snapshot seeds, or pipeline manifests.

**Why this priority**: The current `apps/web/app/persona/[personId]/page.tsx` builds `PersonaCommitBuildRequest` and `PersonaEvidenceTrace` in the browser. That bypasses the PRD v8 ingestion, critic, storage, and commit boundaries and can create unsupported persona state.

**Independent Test**: Can be tested by opening the persona profile workbench and confirming that `sourceDocumentId`, `sourceHash`, `trigger`, `identityStatement`, `evidenceRefId`, `sourceMessageId`, `quote`, `createdAt`, `snapshotSeeds`, and `pipelineManifest` are not manually editable on the formal route.

**Acceptance Scenarios**:

1. **Given** imported source data and confirmed speaker bindings, **When** the user opens the persona profile workbench, **Then** source documents, import quality, bindings, analysis lenses, evidence windows, provider traces, observation records, evidence refs, commits, and documents are shown as module-backed status, selectors, or read-only detail.
2. **Given** required upstream data is missing, **When** the user attempts to build or refresh persona state, **Then** the workbench reports the missing module state and does not replace it with manual DTO fields.
3. **Given** a data-backed commit action is available, **When** the user triggers it, **Then** the API assembles manifests, snapshot seeds, timestamps, parent commit, and head movement from repositories and persona-core services rather than from client-provided DTO fragments.

---

### User Story 3 - Preserve Test Audit Surfaces Without Confusing Them With Production Workbench (Priority: P3)

As a developer or evaluator, I want low-level manual DTO construction to remain available only in explicit test or audit surfaces so contract behavior can still be inspected without leaking those fields into the formal workbench.

**Why this priority**: PRD v8 includes `/test` as an audit console for import, binding, window, raw output, validation, aggregation, commit, snapshot, and answer trace. Manual fixtures are useful there, but should not define the production UX.

**Independent Test**: Can be tested by visiting the explicit test audit route and confirming that any manual timeline, candidate, provider output, or evidence fields are scoped to `/test` labeling and are not imported by production persona workbench pages.

**Acceptance Scenarios**:

1. **Given** a developer opens `/test/evidence`, **When** manual source, speaker, message, claim, quote, or provider output fields are displayed, **Then** the page is clearly labeled as Test Audit and remains outside the formal persona answer/profile workbench.
2. **Given** formal persona workbench routes are rendered, **When** source code is scanned, **Then** they do not call browser-side builders that synthesize `PersonaCommitBuildRequest`, `CandidateObservation`, `EvidenceRef`, `ObservationRecord`, or `PersonaEvidenceTrace` from arbitrary text inputs.
3. **Given** contract tests need low-level endpoints, **When** those endpoints are retained, **Then** they are documented as contract/test or developer-audit surfaces and the formal UI uses repository-backed orchestration/read APIs.

### Edge Cases

- No active PersonaHead exists for a person: the answer workbench shows a blocking empty state and cannot submit a formal answer until a commit-backed PersonaDocument exists.
- A selected historical commit no longer has a PersonaDocument for the target person: the selector marks it unavailable or the API returns a recoverable invalid-reference error.
- Imported source exists but speaker bindings are incomplete: evidence extraction and commit actions remain blocked until target speakers are bound, unknown, or ignored.
- Provider configuration is missing or unhealthy for provider-backed orchestration: implementation must pause under the external provider gate instead of substituting mock provider data.
- Evidence refs exist but quotes fail validation: the formal workbench shows rejected/blocked validation state and does not let the user type replacement quotes.
- User corrections or supplemental notes are entered: they must enter the ingestion path as canonical conversation messages and create a later correction commit, not patch existing evidence or snapshot fields.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The formal persona answer workbench MUST expose exactly one free custom business text input: the user's question.
- **FR-002**: The formal persona answer workbench MUST NOT expose arbitrary text inputs for `workspaceId`, `personId`, `personaCommitId`, `requestedMode`, provider trace ids, evidence ids, source document ids, source hashes, quotes, or policy versions.
- **FR-003**: `personaCommitId` MUST be resolved from active PersonaHead or selected from backend-provided Version History; users MUST NOT type a raw commit id on the formal route.
- **FR-004**: Answer mode MUST be derived by answer policy and returned by the answer result; formal users MUST NOT choose `direct`, `applied`, `bounded`, or `no_answer` as an input mode.
- **FR-005**: The formal persona profile workbench MUST obtain SourceDocument, CanonicalTimelineMessage, Import Quality Report, SpeakerPersonBinding, AnalysisLens, EvidenceWindow, ProviderTrace, EvidenceRef, ObservationRecord, PersonEvidenceIndex, PersonaRepositoryCommit, PersonaHead, PersonaSnapshot, and PersonaDocument state through repositories or backend orchestration APIs.
- **FR-006**: The formal persona profile workbench MUST NOT build `PersonaCommitBuildRequest`, `snapshotSeeds`, `sourceManifest`, `pipelineManifest`, `PersonaEvidenceTrace`, `EvidenceRef`, `ObservationRecord`, or `CanonicalTimelineMessage` in browser code from manual form fields.
- **FR-007**: Data-backed readiness APIs MUST report blockers for missing source import, incomplete binding, missing lens, missing evidence windows, provider failures, validation rejection, missing observations, missing commit, or missing PersonaDocument.
- **FR-008**: Build or refresh actions that create persona commits MUST assemble parent commit, current head, trigger, manifests, snapshot seeds, generated timestamps, snapshots, documents, and PersonaHead movement on the backend.
- **FR-009**: Low-level manual DTO endpoints and UI controls MAY remain only under explicit `/test` or developer-audit surfaces and MUST be excluded from formal workbench navigation and production calls.
- **FR-010**: Formal UI state MUST distinguish selectable module references from read-only derived fields and blocked prerequisites with loading, empty, disabled, validation, and error states.
- **FR-011**: The field governance rules MUST be represented in shared contracts before API routes or UI components depend on them.
- **FR-012**: Implementation tasks MUST update README inventories for every changed direct module under `apps/*` or `packages/*`.

### Key Entities

- **WorkbenchReadiness**: Backend read model for a workspace/person that reports source import, binding, lens, evidence, provider, observation, commit, document, version, and answer readiness.
- **WorkbenchFieldBinding**: Governance record that maps a UI field to its owning PRD v8 module, whether it is editable, selectable, read-only, hidden, or test-only, and which contract/API supplies it.
- **PersonaVersionOption**: Version History item backed by PersonaRepositoryCommit, PersonaHead, and PersonaDocument availability for a target person.
- **WorkbenchEvidenceTrace**: Read-only trace view assembled from stored evidence windows, provider traces, observation records, evidence refs, timeline messages, and source spans.
- **WorkbenchQuestionInput**: The sole formal answer free-text input, paired with backend-resolved person and commit selector state.
- **TestAuditFixture**: Explicit developer-audit payload for low-level contract pages; never accepted as formal persona memory state without critic/storage validation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On formal persona answer routes, automated tests find exactly one editable business free-text input labelled or semantically equivalent to "Question".
- **SC-002**: Formal persona profile routes contain no browser-side functions that synthesize commit requests, evidence traces, timeline messages, evidence refs, or observation records from arbitrary text inputs.
- **SC-003**: Contract tests reject formal workbench answer requests that include raw `requestedMode` or manually typed `personaCommitId` outside backend-provided selectors.
- **SC-004**: Integration tests prove that missing import, binding, evidence, provider, observation, commit, and document prerequisites are surfaced as blockers instead of replaced by manual fields.
- **SC-005**: `/test` audit pages continue to support low-level fixture inspection while production persona routes no longer import those fixture builders or DTO construction helpers.

## Assumptions

- The target scope is the formal persona profile and answer workbench; import upload, binding confirmation, correction submission, and test audit pages may still collect PRD-defined user input in their own modules.
- Existing PRD v8 DTO names and versioned contracts remain authoritative; this feature should add orchestration/read contracts rather than inventing new evidence semantics.
- Existing low-level API routes may remain for contract tests, but production workbench pages should migrate to data-backed read/orchestration APIs.
- Provider-backed implementation work must run the active `.env` / `.env.local` provider availability check before coding or validation.
