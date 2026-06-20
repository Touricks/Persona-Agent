# Tasks: Judgment Transfer Console MVP

**Input**: Design documents from `/specs/001-evidence-persona-prd/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`

**Tests**: Included because the feature spec defines independent tests for each user story and the constitution requires testable demo quality gates.

**Organization**: Tasks are grouped by user story so each story can be implemented and validated independently after the shared foundation.

## Phase 1: Setup

**Purpose**: Prepare shared implementation folders, fixtures, and validation entrypoints.

- [X] T001 Create implementation test directory guide in tests/README.md
- [X] T002 [P] Create contract test folder and placeholder in tests/contract/.gitkeep
- [X] T003 [P] Create integration test folder and placeholder in tests/integration/.gitkeep
- [X] T004 [P] Create unit test folder and placeholder in tests/unit/.gitkeep
- [X] T005 [P] Create e2e test folder and placeholder in tests/e2e/.gitkeep
- [X] T006 [P] Create demo fixture directory guide in reference/fixtures/README.md
- [X] T007 Add local environment documentation for Postgres, Redis/BullMQ, and LLM provider variables in .env.example
- [X] T008 Add validation command notes for this feature in runtime/dev-logs/001-evidence-persona-prd-validation.md

---

## Phase 2: Foundational

**Purpose**: Core contracts, persistence, runtime boundaries, MUI shell, and job infrastructure that block all user stories.

**Critical**: No user story implementation should begin until this phase is complete.

- [X] T009 Create shared branded ID schemas in packages/contracts/src/shared/ids.ts
- [X] T010 Create workflow, answer mode, role, review status, feedback, and memory enums in packages/contracts/src/shared/statuses.ts
- [X] T011 Create shared error and recoverability schemas in packages/contracts/src/shared/errors.ts
- [X] T012 Export shared schemas from packages/contracts/src/index.ts
- [X] T013 Create Drizzle schema barrel in packages/db/src/schema/index.ts
- [X] T014 Create repository error helpers in packages/db/src/repositories/errors.ts
- [X] T015 Create repository transaction boundary in packages/db/src/repositories/transaction.ts
- [X] T016 Update database exports in packages/db/src/index.ts
- [X] T017 Create LLM provider contract in packages/persona-core/src/llm/provider.ts
- [X] T018 Create provider trace and schema-validation helpers in packages/persona-core/src/llm/structured-output.ts
- [X] T019 Create queue name and payload registry in packages/contracts/src/jobs/index.ts
- [X] T020 Update worker queue registry for timeline, card, answer, and memory jobs in apps/worker/src/queues.ts
- [X] T021 Update worker dispatcher skeleton in apps/worker/src/worker.ts
- [X] T022 Update API app route mounting pattern in apps/api/src/app.ts
- [X] T023 Update API validation middleware to consume Zod schemas from packages/contracts in apps/api/src/middleware/validation.ts
- [X] T024 Update API error middleware for recoverability payloads in apps/api/src/middleware/errors.ts
- [X] T025 [P] Create MUI theme provider for the web app in apps/web/src/theme.ts
- [X] T026 Create web app providers wrapper for MUI and TanStack Query in apps/web/app/providers.tsx
- [X] T027 Update Next layout to use shared providers in apps/web/app/layout.tsx
- [X] T028 [P] Create reusable workflow shell components in packages/ui/src/workflow/WorkflowShell.tsx
- [X] T029 [P] Create reusable loading, empty, and error state components in packages/ui/src/workflow/WorkflowStates.tsx
- [X] T030 Create fixture loader utility for tests in tests/utils/fixtures.ts
- [X] T031 Create API test client utility in tests/utils/api-client.ts

**Checkpoint**: Foundation ready. User story work can begin in priority order or in parallel by owner.

---

## Phase 3: User Story 1 - Import Evidence And Bind Speakers (Priority: P1)

**Goal**: User creates a workspace, uploads a `.txt` transcript, reviews a speaker-neutral timeline, and binds source speakers before transfer answers are allowed.

**Independent Test**: Use a prepared WeChat-style or Feishu-style fixture, complete upload and binding, and verify timeline order, labels, source text, spans, parse confidence, and no product-role assignment before binding.

### Tests for User Story 1

- [X] T032 [P] [US1] Add workspace and upload contract tests in tests/contract/workspace-import.contract.test.ts
- [X] T033 [P] [US1] Add timeline normalization unit tests in tests/unit/timeline-normalization.test.ts
- [ ] T034 [P] [US1] Add role-binding integration test in tests/integration/role-binding.integration.test.ts
- [ ] T035 [P] [US1] Add upload-to-binding Playwright flow in tests/e2e/us1-import-bind.spec.ts

### Implementation for User Story 1

- [X] T036 [P] [US1] Create workspace contract schemas in packages/contracts/src/workspaces.ts
- [X] T037 [P] [US1] Create source document and timeline contract schemas in packages/contracts/src/source-documents.ts
- [X] T038 [P] [US1] Create speaker binding contract schemas in packages/contracts/src/speaker-bindings.ts
- [X] T039 [US1] Export US1 contracts from packages/contracts/src/index.ts
- [ ] T040 [P] [US1] Create workspace, source document, timeline, and speaker binding Drizzle schemas in packages/db/src/schema/workspaces.ts
- [ ] T041 [US1] Create workspace repository in packages/db/src/repositories/workspaces.ts
- [ ] T042 [US1] Create source document and timeline repository in packages/db/src/repositories/source-documents.ts
- [ ] T043 [US1] Create speaker binding repository in packages/db/src/repositories/speaker-bindings.ts
- [X] T044 [P] [US1] Implement WeChat transcript parser in packages/persona-core/src/normalization/wechat.ts
- [X] T045 [P] [US1] Implement Feishu transcript parser in packages/persona-core/src/normalization/feishu.ts
- [X] T046 [P] [US1] Implement meeting transcript parser in packages/persona-core/src/normalization/meeting.ts
- [X] T047 [US1] Implement speaker-neutral canonical timeline policy in packages/persona-core/src/normalization/canonical-timeline.ts
- [ ] T048 [US1] Implement timeline normalization worker job in apps/worker/src/jobs/normalize-timeline.ts
- [ ] T049 [US1] Implement workspace, upload, timeline, and binding API routes in apps/api/src/modules/workspaces/router.ts
- [ ] T050 [US1] Implement workspace, upload, timeline, and binding API service in apps/api/src/modules/workspaces/service.ts
- [ ] T051 [P] [US1] Create workspace setup MUI form in apps/web/app/workspaces/new/page.tsx
- [ ] T052 [P] [US1] Create upload and timeline review MUI components in packages/ui/src/workflow/UploadTimelineReview.tsx
- [ ] T053 [P] [US1] Create speaker binding MUI component in packages/ui/src/workflow/SpeakerBindingForm.tsx
- [ ] T054 [US1] Create workspace flow page with upload, timeline, and binding states in apps/web/app/workspaces/[workspaceId]/page.tsx

**Checkpoint**: User Story 1 is independently demoable and blocks answer generation until binding is complete.

---

## Phase 4: User Story 2 - Review Learned Pattern Summary In User Frontend (Priority: P2)

**Goal**: Standard user frontend shows a compact learned pattern summary with evidence expansion and disable behavior, without requiring full internal card audit.

**Independent Test**: After binding speakers for a fixture, run extraction and verify summaries, evidence expansion, disable behavior, and no full card-by-card review requirement in the standard frontend.

### Tests for User Story 2

- [ ] T055 [P] [US2] Add attitude card extraction contract tests in tests/contract/attitude-cards.contract.test.ts
- [ ] T056 [P] [US2] Add learned pattern summary unit tests in tests/unit/learned-pattern-summary.test.ts
- [ ] T057 [P] [US2] Add standard summary UI Playwright flow in tests/e2e/us2-learned-summary.spec.ts

### Implementation for User Story 2

- [ ] T058 [P] [US2] Create evidence span and attitude card contract schemas in packages/contracts/src/attitude-cards.ts
- [ ] T059 [P] [US2] Create learned pattern summary contract schemas in packages/contracts/src/learned-patterns.ts
- [ ] T060 [US2] Export US2 contracts from packages/contracts/src/index.ts
- [ ] T061 [P] [US2] Create evidence span and attitude card Drizzle schemas in packages/db/src/schema/attitude-cards.ts
- [ ] T062 [US2] Create evidence span and attitude card repositories in packages/db/src/repositories/attitude-cards.ts
- [ ] T063 [US2] Implement evidence span segmentation policy in packages/persona-core/src/evidence/evidence-spans.ts
- [ ] T064 [US2] Implement attitude card extraction prompt and schema helpers in packages/persona-core/src/cards/attitude-card-extraction.ts
- [ ] T065 [US2] Implement learned pattern summary policy in packages/persona-core/src/cards/learned-pattern-summary.ts
- [ ] T066 [US2] Implement attitude card extraction worker job in apps/worker/src/jobs/extract-attitude-cards.ts
- [ ] T067 [US2] Implement learned pattern summary API routes in apps/api/src/modules/learned-patterns/router.ts
- [ ] T068 [US2] Implement learned pattern summary API service in apps/api/src/modules/learned-patterns/service.ts
- [ ] T069 [P] [US2] Create learned pattern summary MUI component in packages/ui/src/evidence/LearnedPatternSummary.tsx
- [ ] T070 [P] [US2] Create evidence expansion drawer component in packages/ui/src/evidence/EvidenceDrawer.tsx
- [ ] T071 [US2] Integrate learned pattern summary and disable action into apps/web/app/workspaces/[workspaceId]/page.tsx

**Checkpoint**: User Story 2 is independently testable from a bound workspace through standard frontend summary review.

---

## Phase 5: User Story 2T - Audit Attitude Cards In Test Frontend (Priority: P2T)

**Goal**: `/test` exposes full attitude card, support type, confidence, evidence span, review status, and disabled-card behavior for testers.

**Independent Test**: Open `/test`, load a prepared workspace, accept, edit, disable, defer, re-enable cards, compare summaries to cards, and trace each card to evidence spans.

### Tests for User Story 2T

- [ ] T072 [P] [US2T] Add attitude card audit API integration tests in tests/integration/attitude-card-audit.integration.test.ts
- [ ] T073 [P] [US2T] Add `/test` card audit Playwright flow in tests/e2e/us2t-card-audit.spec.ts

### Implementation for User Story 2T

- [ ] T074 [US2T] Extend attitude card API route for accept, edit, disable, defer, and re-enable actions in apps/api/src/modules/attitude-cards/router.ts
- [ ] T075 [US2T] Extend attitude card API service for review status transitions in apps/api/src/modules/attitude-cards/service.ts
- [ ] T076 [US2T] Add disabled-card exclusion repository query in packages/db/src/repositories/attitude-cards.ts
- [ ] T077 [US2T] Implement card review state transition policy in packages/persona-core/src/cards/card-review-policy.ts
- [ ] T078 [P] [US2T] Create attitude card audit table component in packages/ui/src/evidence/AttitudeCardAuditTable.tsx
- [ ] T079 [P] [US2T] Create evidence span inspector component in packages/ui/src/evidence/EvidenceSpanInspector.tsx
- [ ] T080 [P] [US2T] Create card edit dialog component in packages/ui/src/evidence/AttitudeCardEditDialog.tsx
- [ ] T081 [US2T] Create `/test` workspace audit route in apps/web/app/test/workspaces/[workspaceId]/page.tsx
- [ ] T082 [US2T] Add learned-summary-to-card comparison panel in apps/web/app/test/workspaces/[workspaceId]/cards/page.tsx

**Checkpoint**: User Story 2T can validate extraction quality and disabled-card behavior without changing the standard user flow.

---

## Phase 6: User Story 3 - Ask A New Transfer Question (Priority: P3)

**Goal**: User asks a transfer question and receives direct, applied, bounded, or no-answer guidance with citations and boundaries.

**Independent Test**: Submit at least 10 prepared transfer questions against a reviewed fixture and audit answer mode, card usage, citations, and unsupported claim behavior.

### Tests for User Story 3

- [ ] T083 [P] [US3] Add transfer question and answer contract tests in tests/contract/transfer-answer.contract.test.ts
- [ ] T084 [P] [US3] Add retrieval and answer policy unit tests in tests/unit/transfer-answer-policy.test.ts
- [ ] T085 [P] [US3] Add answer-generation integration tests in tests/integration/transfer-answer.integration.test.ts
- [ ] T086 [P] [US3] Add standard transfer answer Playwright flow in tests/e2e/us3-transfer-answer.spec.ts

### Implementation for User Story 3

- [ ] T087 [P] [US3] Create transfer question and answer contract schemas in packages/contracts/src/transfer-answers.ts
- [ ] T088 [US3] Export transfer answer contracts from packages/contracts/src/index.ts
- [ ] T089 [P] [US3] Create transfer question, transfer answer, and answer citation Drizzle schemas in packages/db/src/schema/transfer-answers.ts
- [ ] T090 [US3] Create transfer answer repository in packages/db/src/repositories/transfer-answers.ts
- [ ] T091 [US3] Implement Postgres-backed evidence and card retrieval policy in packages/persona-core/src/retrieval/postgres-retrieval-policy.ts
- [ ] T092 [US3] Implement answer mode policy in packages/persona-core/src/answers/answer-mode-policy.ts
- [ ] T093 [US3] Implement bounded/no-answer response composer in packages/persona-core/src/answers/response-composer.ts
- [ ] T094 [US3] Implement transfer answer worker job in apps/worker/src/jobs/generate-transfer-answer.ts
- [ ] T095 [US3] Implement transfer question and answer API routes in apps/api/src/modules/transfer-answers/router.ts
- [ ] T096 [US3] Implement transfer question and answer API service in apps/api/src/modules/transfer-answers/service.ts
- [ ] T097 [P] [US3] Create transfer question MUI form in packages/ui/src/workflow/TransferQuestionForm.tsx
- [ ] T098 [P] [US3] Create transfer answer display component in packages/ui/src/evidence/TransferAnswerPanel.tsx
- [ ] T099 [P] [US3] Create answer citation and boundary component in packages/ui/src/evidence/AnswerCitationPanel.tsx
- [ ] T100 [US3] Integrate transfer question and answer UI into apps/web/app/workspaces/[workspaceId]/page.tsx
- [ ] T101 [US3] Add 10-question transfer eval fixture in reference/fixtures/transfer-questions.json

**Checkpoint**: User Story 3 provides the core demo payoff with answer modes, citations, and no-answer behavior.

---

## Phase 7: User Story 4 - Submit Dislike Feedback As Long-Term Correction Guidance (Priority: P4)

**Goal**: User clicks dislike, selects a feedback type, optionally enters details, and creates long-term correction guidance that changes related future answers.

**Independent Test**: Click dislike on an answer, submit feedback, verify answer context, feedback type, details, cards, evidence spans, derived correction guidance, later answer behavior, and `/test` inspect/revoke/replay-check.

### Tests for User Story 4

- [ ] T102 [P] [US4] Add feedback and correction contract tests in tests/contract/feedback-corrections.contract.test.ts
- [ ] T103 [P] [US4] Add correction guidance policy unit tests in tests/unit/correction-guidance-policy.test.ts
- [ ] T104 [P] [US4] Add feedback-to-correction integration tests in tests/integration/feedback-correction.integration.test.ts
- [ ] T105 [P] [US4] Add dislike feedback Playwright flow in tests/e2e/us4-dislike-feedback.spec.ts

### Implementation for User Story 4

- [ ] T106 [P] [US4] Create feedback event and correction guidance contract schemas in packages/contracts/src/corrections.ts
- [ ] T107 [US4] Export correction contracts from packages/contracts/src/index.ts
- [ ] T108 [P] [US4] Create feedback event and correction guidance Drizzle schemas in packages/db/src/schema/corrections.ts
- [ ] T109 [US4] Create correction guidance repository in packages/db/src/repositories/corrections.ts
- [ ] T110 [US4] Implement feedback-to-correction classifier in packages/persona-core/src/corrections/feedback-classifier.ts
- [ ] T111 [US4] Implement correction guidance application policy in packages/persona-core/src/corrections/guidance-policy.ts
- [ ] T112 [US4] Update transfer answer worker to apply active correction guidance in apps/worker/src/jobs/generate-transfer-answer.ts
- [ ] T113 [US4] Implement feedback and correction API routes in apps/api/src/modules/corrections/router.ts
- [ ] T114 [US4] Implement feedback and correction API service in apps/api/src/modules/corrections/service.ts
- [ ] T115 [P] [US4] Create dislike feedback MUI dialog in packages/ui/src/correction/DislikeFeedbackDialog.tsx
- [ ] T116 [P] [US4] Create correction guidance manager component for `/test` in packages/ui/src/correction/CorrectionGuidanceManager.tsx
- [ ] T117 [US4] Integrate dislike feedback dialog into packages/ui/src/evidence/TransferAnswerPanel.tsx
- [ ] T118 [US4] Add correction guidance `/test` route in apps/web/app/test/workspaces/[workspaceId]/corrections/page.tsx

**Checkpoint**: User Story 4 closes the trust repair loop and makes correction guidance auditable.

---

## Phase 8: User Story 4M - Audit Memory Document In Test Frontend (Priority: P4T)

**Goal**: `/test` exposes LLM-written Memory Document versions, source-linked entries, patch validation, revocation, and no-op indexer readiness.

**Independent Test**: Submit dislike feedback, verify a memory write job creates a valid Memory Patch, persists a Memory Document version, shows source-linked entries in `/test`, and calls no-op MemoryIndexer without Qdrant or Neo4j.

### Tests for User Story 4M

- [ ] T119 [P] [US4M] Add memory contract tests in tests/contract/memory-document.contract.test.ts
- [ ] T120 [P] [US4M] Add memory patch validation unit tests in tests/unit/memory-patch-validation.test.ts
- [ ] T121 [P] [US4M] Add memory write worker integration tests in tests/integration/memory-document-write.integration.test.ts
- [ ] T122 [P] [US4M] Add `/test` memory audit Playwright flow in tests/e2e/us4m-memory-document.spec.ts

### Implementation for User Story 4M

- [ ] T123 [P] [US4M] Create memory document, memory entry, memory patch, and indexer contract schemas in packages/contracts/src/memory.ts
- [ ] T124 [US4M] Export memory contracts from packages/contracts/src/index.ts
- [ ] T125 [P] [US4M] Create memory document, memory entry, and memory patch Drizzle schemas in packages/db/src/schema/memory.ts
- [ ] T126 [US4M] Create memory repository in packages/db/src/repositories/memory.ts
- [ ] T127 [US4M] Implement Memory Patch input builder in packages/persona-core/src/memory/build-memory-input.ts
- [ ] T128 [US4M] Implement Memory Patch validator and applier in packages/persona-core/src/memory/apply-memory-patch.ts
- [ ] T129 [US4M] Implement rendered Memory Document builder in packages/persona-core/src/memory/render-memory-document.ts
- [ ] T130 [US4M] Implement MemoryRetriever and no-op MemoryIndexer in packages/persona-core/src/memory/memory-indexer.ts
- [ ] T131 [US4M] Implement memory document write worker job in apps/worker/src/jobs/write-memory-document.ts
- [ ] T132 [US4M] Update feedback and correction service to enqueue memory write jobs in apps/api/src/modules/corrections/service.ts
- [ ] T133 [US4M] Implement memory document API routes in apps/api/src/modules/memory/router.ts
- [ ] T134 [US4M] Implement memory document API service in apps/api/src/modules/memory/service.ts
- [ ] T135 [US4M] Update transfer answer worker to retrieve active memory entries in apps/worker/src/jobs/generate-transfer-answer.ts
- [ ] T136 [P] [US4M] Create Memory Document viewer component in packages/ui/src/correction/MemoryDocumentViewer.tsx
- [ ] T137 [P] [US4M] Create Memory Entry source-link table component in packages/ui/src/correction/MemoryEntrySourceTable.tsx
- [ ] T138 [US4M] Add `/test` memory audit route in apps/web/app/test/workspaces/[workspaceId]/memory/page.tsx

**Checkpoint**: User Story 4M proves long-term memory is auditable and future-ready without vector or graph infrastructure.

---

## Phase 9: User Story 5 - Use Personality Orientation As A Learning Hint (Priority: P5)

**Goal**: User can add optional self and target MBTI/OCEAN or free-text orientation, and the system labels it as assumption without overriding evidence.

**Independent Test**: Add orientation assumptions, review summaries, generate an answer, and verify orientation is labeled and cannot override evidence, no-answer policy, reviewed cards, learned summaries, correction guidance, or Memory Document entries.

### Tests for User Story 5

- [ ] T139 [P] [US5] Add orientation contract tests in tests/contract/orientation.contract.test.ts
- [ ] T140 [P] [US5] Add orientation policy unit tests in tests/unit/orientation-policy.test.ts
- [ ] T141 [P] [US5] Add orientation UI Playwright flow in tests/e2e/us5-orientation.spec.ts

### Implementation for User Story 5

- [ ] T142 [US5] Extend workspace contract schemas with orientation assumptions in packages/contracts/src/workspaces.ts
- [ ] T143 [US5] Extend workspace Drizzle schema for orientation fields in packages/db/src/schema/workspaces.ts
- [ ] T144 [US5] Implement orientation assumption policy in packages/persona-core/src/orientation/orientation-policy.ts
- [ ] T145 [US5] Update workspace API service to persist and return orientation assumptions in apps/api/src/modules/workspaces/service.ts
- [ ] T146 [P] [US5] Create orientation MUI form section in packages/ui/src/workflow/OrientationFields.tsx
- [ ] T147 [US5] Integrate orientation fields into workspace setup page in apps/web/app/workspaces/new/page.tsx
- [ ] T148 [US5] Update learned summary and answer rendering to label orientation as assumption in packages/ui/src/evidence/LearnedPatternSummary.tsx

**Checkpoint**: User Story 5 improves onboarding intent while preserving evidence-first behavior.

---

## Phase 10: User Story 6 - Record Evidence Gaps (Priority: P6)

**Goal**: Unsupported questions create lightweight evidence gaps that are useful for follow-up without becoming persona facts.

**Independent Test**: Ask unsupported questions, verify no-answer or bounded refusal behavior, persisted gaps, similar-gap aggregation, and `/test` confirmation that gaps are not used as attitude cards or active persona facts.

### Tests for User Story 6

- [ ] T149 [P] [US6] Add evidence gap contract tests in tests/contract/evidence-gaps.contract.test.ts
- [ ] T150 [P] [US6] Add evidence gap policy unit tests in tests/unit/evidence-gap-policy.test.ts
- [ ] T151 [P] [US6] Add unsupported-question integration tests in tests/integration/evidence-gap.integration.test.ts
- [ ] T152 [P] [US6] Add `/test` evidence gap Playwright flow in tests/e2e/us6-evidence-gap.spec.ts

### Implementation for User Story 6

- [ ] T153 [P] [US6] Create evidence gap contract schemas in packages/contracts/src/evidence-gaps.ts
- [ ] T154 [US6] Export evidence gap contracts from packages/contracts/src/index.ts
- [ ] T155 [P] [US6] Create evidence gap Drizzle schema in packages/db/src/schema/evidence-gaps.ts
- [ ] T156 [US6] Create evidence gap repository in packages/db/src/repositories/evidence-gaps.ts
- [ ] T157 [US6] Implement evidence gap policy and similar-gap aggregation in packages/persona-core/src/evidence-gaps/gap-policy.ts
- [ ] T158 [US6] Update transfer answer worker to persist and aggregate evidence gaps in apps/worker/src/jobs/generate-transfer-answer.ts
- [ ] T159 [US6] Implement evidence gap API routes in apps/api/src/modules/evidence-gaps/router.ts
- [ ] T160 [US6] Implement evidence gap API service in apps/api/src/modules/evidence-gaps/service.ts
- [ ] T161 [P] [US6] Create evidence gap audit component in packages/ui/src/evidence/EvidenceGapAudit.tsx
- [ ] T162 [US6] Add `/test` evidence gap route in apps/web/app/test/workspaces/[workspaceId]/evidence-gaps/page.tsx

**Checkpoint**: User Story 6 makes unsupported questions auditable without expanding P0 into interview-mode collection.

---

## Final Phase: Polish & Cross-Cutting Concerns

**Purpose**: Cross-story hardening, docs, eval readiness, and validation.

- [ ] T163 [P] Update implementation notes for module ownership in docs/ownership/team-ownership.md
- [ ] T164 [P] Update API contract summary after implementation in specs/001-evidence-persona-prd/contracts/api-contracts.md
- [ ] T165 [P] Update quickstart validation notes after implementation in specs/001-evidence-persona-prd/quickstart.md
- [ ] T166 Run pnpm lint and record results in runtime/dev-logs/001-evidence-persona-prd-validation.md
- [ ] T167 Run pnpm typecheck and record results in runtime/dev-logs/001-evidence-persona-prd-validation.md
- [ ] T168 Run pnpm test and record results in runtime/dev-logs/001-evidence-persona-prd-validation.md
- [ ] T169 Run pnpm test:e2e and record results in runtime/dev-logs/001-evidence-persona-prd-validation.md
- [ ] T170 Run 10-question fixture eval and record answer-mode/citation results in runtime/dev-logs/001-evidence-persona-prd-eval.md
- [ ] T171 Verify `/test` audit surfaces for cards, corrections, memory, and gaps in runtime/dev-logs/001-evidence-persona-prd-validation.md
- [ ] T172 Document accepted implementation deviations or follow-up issues in specs/001-evidence-persona-prd/quickstart.md

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1 and blocks all user stories.
- Phase 3 US1 depends on Phase 2.
- Phase 4 US2 depends on Phase 3 because cards require bound speakers and timeline evidence.
- Phase 5 US2T depends on Phase 4 because `/test` audits generated cards.
- Phase 6 US3 depends on Phase 4 and can run before US2T if backend card status contracts are complete.
- Phase 7 US4 depends on Phase 6 because feedback attaches to transfer answers.
- Phase 8 US4M depends on Phase 7 because Memory Document uses feedback and correction guidance.
- Phase 9 US5 depends on Phase 2 and can run after US1 workspace contracts are stable.
- Phase 10 US6 depends on Phase 6 because gaps are produced by answer generation.
- Final Phase depends on all intended MVP stories.

### User Story Dependencies

- US1 is the MVP entry slice.
- US2 depends on US1.
- US2T depends on US2.
- US3 depends on US2.
- US4 depends on US3.
- US4M depends on US4.
- US5 can run after US1 contracts are stable.
- US6 depends on US3.

### Parallel Opportunities

- Setup tasks T002-T006 can run in parallel.
- Foundational tasks T025, T028, T029, T030, and T031 can run in parallel after shared contracts begin.
- US1 parser tasks T044, T045, and T046 can run in parallel.
- US2 contract, schema, and UI tasks T058, T059, T061, T069, and T070 can run in parallel.
- US2T UI tasks T078, T079, and T080 can run in parallel.
- US3 tests T083-T086 can run in parallel before implementation.
- US4 tests T102-T105 can run in parallel before implementation.
- US4M tests T119-T122 can run in parallel before implementation.
- US5 tests T139-T141 can run in parallel before implementation.
- US6 tests T149-T152 can run in parallel before implementation.

---

## Parallel Examples

### User Story 1

```bash
Task: "T032 [US1] Add workspace and upload contract tests in tests/contract/workspace-import.contract.test.ts"
Task: "T033 [US1] Add timeline normalization unit tests in tests/unit/timeline-normalization.test.ts"
Task: "T044 [US1] Implement WeChat transcript parser in packages/persona-core/src/normalization/wechat.ts"
Task: "T045 [US1] Implement Feishu transcript parser in packages/persona-core/src/normalization/feishu.ts"
Task: "T046 [US1] Implement meeting transcript parser in packages/persona-core/src/normalization/meeting.ts"
```

### User Story 4M

```bash
Task: "T123 [US4M] Create memory document, memory entry, memory patch, and indexer contract schemas in packages/contracts/src/memory.ts"
Task: "T125 [US4M] Create memory document, memory entry, and memory patch Drizzle schemas in packages/db/src/schema/memory.ts"
Task: "T136 [US4M] Create Memory Document viewer component in packages/ui/src/correction/MemoryDocumentViewer.tsx"
Task: "T137 [US4M] Create Memory Entry source-link table component in packages/ui/src/correction/MemoryEntrySourceTable.tsx"
```

### User Story 6

```bash
Task: "T149 [US6] Add evidence gap contract tests in tests/contract/evidence-gaps.contract.test.ts"
Task: "T150 [US6] Add evidence gap policy unit tests in tests/unit/evidence-gap-policy.test.ts"
Task: "T161 [US6] Create evidence gap audit component in packages/ui/src/evidence/EvidenceGapAudit.tsx"
```

---

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete US1 to prove import, speaker-neutral timeline, and role binding.
3. Complete US2 to show user-facing learned pattern summary.
4. Complete US3 to demonstrate the core judgment transfer answer.
5. Stop and validate the core demo before adding correction and memory.

### Incremental Delivery

1. US1: Import and binding demo.
2. US2: Learned pattern summary demo.
3. US2T: Internal card audit demo.
4. US3: Transfer answer demo.
5. US4: Dislike feedback and correction guidance demo.
6. US4M: Memory Document audit and no-op indexer demo.
7. US5: Orientation hints.
8. US6: Evidence gap audit.

### Three-Person Parallel Plan

1. Frontend/Product Owner: MUI workflow, learned summary, answer UI, feedback dialog, and `/test` audit surfaces.
2. Backend/Contracts Owner: Zod contracts, Hono routes, Drizzle schemas, repositories, workflow statuses, and error states.
3. AI/Retrieval/Evaluation Owner: normalization, extraction, retrieval, answer policy, correction policy, Memory Patch policy, and eval fixtures.

## Format Validation

All tasks above use the required checklist format:

```text
checkbox + task id + optional [P] + optional story label + description with file path
```
