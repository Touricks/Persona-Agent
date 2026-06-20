# Feature Specification: Judgment Transfer Console MVP

**Feature Branch**: `main` (setup returned no feature branch)

**Created**: 2026-06-19

**Status**: Draft

**Input**: Derived from `PRD.md` v0.2 restart draft on 2026-06-19 and
Memory Document planning update on 2026-06-20.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Import Evidence And Bind Speakers (Priority: P1)

As a user, I want to create a persona learning workspace, upload a real transcript,
review the speaker-neutral timeline, and bind each source speaker to `ideal_role`,
`user`, or `others`, so later answers use the right evidence target.

**Why this priority**: The product is unsafe and not meaningful without preserving
source evidence and requiring explicit role binding.

**Independent Test**: Use a prepared WeChat-style or Feishu-style `.txt` fixture,
complete upload and role binding, and verify that the normalized timeline preserves
message order, source speaker labels, source text, source spans, and parse
confidence without assigning product roles before user confirmation.

**Acceptance Scenarios**:

1. **Given** a supported `.txt` transcript, **When** the user uploads it, **Then**
   the system creates a source document and speaker-neutral canonical timeline.
2. **Given** a timeline with source speakers, **When** the user binds one speaker
   as `ideal_role` and one as `user`, **Then** transfer answering becomes eligible.
3. **Given** a timeline before role binding, **When** the user attempts to ask a
   transfer question, **Then** the system blocks the answer and asks for binding.

---

### User Story 2 - Review Learned Pattern Summary In User Frontend (Priority: P2)

As a user in the standard frontend, I want to see a small, understandable learned
pattern summary from the target speaker's evidence, with the option to expand
supporting evidence or disable an obviously wrong pattern, so I can confidently
ask a new question without auditing internal cards one by one.

**Why this priority**: Learned pattern summaries are the user-facing bridge
between past conversation evidence and new problem guidance. Full card audit is
important, but it belongs in the `/test` frontend rather than the normal user flow.

**Independent Test**: After binding speakers for a prepared fixture, run extraction
and verify that the standard frontend shows summarized learned patterns, supports
evidence expansion, allows disabling a wrong pattern, and does not require the
user to accept, edit, or defer every internal card.

**Acceptance Scenarios**:

1. **Given** a bound workspace, **When** extraction completes, **Then** the user
   sees a small set of learned pattern summaries.
2. **Given** a learned pattern summary, **When** the user expands it, **Then** the
   user can inspect the supporting evidence and support type.
3. **Given** a visibly wrong learned pattern, **When** the user disables it, **Then**
   underlying disabled cards are not used in transfer answers unless re-enabled.
4. **Given** the user is in the standard frontend, **When** learned patterns are
   displayed, **Then** the user is not required to accept, edit, or defer every
   internal attitude card.

---

### User Story 2T - Audit Attitude Cards In Test Frontend (Priority: P2T)

As a tester, judge, or developer in `/test`, I want to inspect every attitude card,
support type, confidence score, evidence span, review status, and disabled-card
effect, so I can validate extraction quality and evidence support without exposing
this full audit surface to normal users.

**Why this priority**: The full attitude-card audit is essential for demo trust,
but it is a test frontend responsibility rather than the default user experience.

**Independent Test**: Open the standard frontend URL with `/test`, load a prepared
workspace, and verify that attitude cards can be accepted, edited, disabled,
deferred, re-enabled, compared to the standard learned pattern summary, and traced
to evidence spans.

**Acceptance Scenarios**:

1. **Given** a workspace with extracted cards, **When** a tester opens `/test`,
   **Then** each card shows claim, category, support type, confidence, review
   status, and evidence span references.
2. **Given** a card in `/test`, **When** the tester disables it, **Then** a later
   transfer answer audit shows that the disabled card was excluded.
3. **Given** a standard learned pattern summary, **When** the tester opens `/test`,
   **Then** the tester can compare that summary to the underlying attitude cards.

---

### User Story 3 - Ask A New Transfer Question (Priority: P3)

As a user, I want to ask a current or similar new question and receive guidance
based on reviewed cards and cited evidence, so past conversations help with a
present decision without pretending to fully represent a person.

**Why this priority**: This is the demo payoff and proves the console is not just
a chat history search box.

**Independent Test**: Submit at least 10 prepared transfer questions against a
reviewed fixture and audit answer mode, card usage, citations, and unsupported
claim behavior.

**Acceptance Scenarios**:

1. **Given** accepted cards and evidence spans, **When** the user asks a supported
   question, **Then** the answer uses `direct`, `applied`, or `bounded` mode with
   card and evidence citations.
2. **Given** weak but directionally useful support, **When** the user asks a
   transfer question, **Then** the system returns bounded guidance rather than
   unsupported certainty.
3. **Given** insufficient evidence, **When** the user asks a question, **Then** the
   system returns `no_answer` or records an evidence gap.

---

### User Story 4 - Submit Dislike Feedback As Long-Term Correction Guidance (Priority: P4)

As a user, I want to click dislike on an answer, choose a feedback type, and
optionally enter details in a feedback dialog similar to ChatGPT, so my feedback
is saved as long-term correction guidance without requiring me to manage internal
cards or database records.

**Why this priority**: Correction is the trust repair path for the demo and future
iterations, but the standard user experience should feel like natural answer
feedback rather than an admin console.

**Independent Test**: Click dislike on a generated answer, select a feedback type,
enter optional details, submit the dialog, and verify that the system stores the
answer context, feedback type, details, used cards, evidence spans, and derived
long-term correction guidance that changes a later related answer.

**Acceptance Scenarios**:

1. **Given** a completed answer, **When** the user clicks dislike, **Then** a
   feedback dialog opens.
2. **Given** the feedback dialog is open, **When** the user selects a type such as
   incorrect or incomplete, not what I asked for, slow or buggy, style or tone,
   safety or legal concern, or other, **Then** the selected type is saved with
   the answer context.
3. **Given** the user enters optional details, **When** feedback is submitted,
   **Then** the system stores those details as part of a feedback event.
4. **Given** submitted feedback, **When** the system derives correction guidance,
   **Then** later related answers follow that guidance without rewriting source
   evidence.
5. **Given** correction guidance exists, **When** a tester opens `/test`, **Then**
   the tester can inspect, revoke, and replay-check the guidance.

---

### User Story 4M - Audit Memory Document In Test Frontend (Priority: P4T)

As a tester, judge, or developer in `/test`, I want to inspect the LLM-written
Memory Document, each memory entry's source links, and version history, so I can
confirm long-term memory remains evidence-linked and ready for future vector or
graph indexing without requiring Qdrant or Neo4j in P0.

**Why this priority**: Memory Document is the P0 long-term memory layer for
feedback and reviewed patterns. It should be auditable before any vector or graph
database is introduced.

**Independent Test**: Submit dislike feedback and ensure a background memory
write job creates a validated Memory Patch, persists a new Memory Document
version, shows source-linked entries in `/test`, and keeps the P0 MemoryIndexer
as a no-op adapter.

**Acceptance Scenarios**:

1. **Given** accepted or edited attitude cards and active correction guidance,
   **When** the memory write job completes, **Then** the system persists a new
   Memory Document version and entries.
2. **Given** a memory entry, **When** a tester opens `/test`, **Then** the entry
   shows its source attitude card, evidence span, feedback event, correction
   guidance, or evidence gap references.
3. **Given** a memory entry is revoked in `/test`, **When** a later answer is
   generated, **Then** the revoked entry does not influence answer behavior.
4. **Given** P0 runs without Qdrant or Neo4j, **When** memory entries are saved,
   **Then** the no-op MemoryIndexer accepts the index request without requiring
   external vector or graph infrastructure.

---

### User Story 5 - Use Personality Orientation As A Learning Hint (Priority: P5)

As a user, I want to optionally describe my own and the target person's MBTI/OCEAN
or learning direction, so the system can explain what I may be trying to learn
without treating those inputs as facts.

**Why this priority**: Orientation helps users express intent, but must not
override evidence.

**Independent Test**: Add orientation assumptions, review learned pattern
summaries, generate an answer, and verify that orientation is labeled as
user-provided assumption and never overrides evidence, no-answer policy, reviewed
cards, learned summaries, or correction guidance.

**Acceptance Scenarios**:

1. **Given** optional orientation inputs, **When** the workspace is displayed,
   **Then** the system labels them as subjective assumptions.
2. **Given** orientation that conflicts with evidence, **When** cards or answers
   are shown, **Then** the conflict is surfaced as a learning prompt rather than
   silently resolved.

---

### User Story 6 - Record Evidence Gaps (Priority: P6)

As a user or tester, I want unsupported questions to create lightweight evidence
gaps, so I know what material is missing without the system converting gaps into
persona facts.

**Why this priority**: Evidence gaps make no-answer behavior useful and auditable
without expanding P0 into a full interview or data-collection product.

**Independent Test**: Ask an unsupported transfer question, verify that the answer
uses `no_answer` or bounded refusal behavior, persists an evidence gap, aggregates
similar gaps, and prevents the gap from becoming an attitude card or memory fact.

**Acceptance Scenarios**:

1. **Given** insufficient evidence, **When** the user asks a transfer question,
   **Then** the system records an evidence gap and avoids unsupported persona
   claims.
2. **Given** a similar unsupported question has already produced a gap, **When** a
   later related question is asked, **Then** the system links or aggregates the
   gap instead of creating duplicate persona facts.
3. **Given** a tester opens `/test`, **When** evidence gaps are displayed, **Then**
   the tester can confirm gaps are not used as attitude cards or active persona
   facts.

### Edge Cases

- Unsupported file format or unreadable upload.
- Transcript with missing timestamps.
- Transcript with ambiguous or repeated speaker labels.
- Transcript with only one speaker.
- Timeline parse succeeds with low confidence warnings.
- User attempts transfer answer before binding `ideal_role` and `user`.
- Extraction returns invalid or evidence-free cards.
- User disables every proposed card.
- Transfer question is unrelated to available evidence.
- LLM/provider call fails or times out.
- User-provided MBTI/OCEAN conflicts with reviewed evidence.
- User submits dislike feedback without optional details.
- User submits feedback that conflicts with earlier correction guidance.
- LLM returns a malformed Memory Patch.
- Memory Document entry has no valid source reference.
- Revoked memory entry is still selected for a later answer.
- Tester opens `/test` for a workspace with no completed extraction or answer.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: System MUST provide two frontend modules: a standard user frontend
  at the normal URL and a test frontend at the same URL with `/test` appended.
- **FR-002**: The standard user frontend MUST guide users from workspace creation
  through upload, timeline review, role binding, learned pattern summary, transfer
  answer, and dislike feedback.
- **FR-003**: The `/test` frontend MUST expose timeline inspection, role-binding
  audit, attitude-card audit, evidence-span inspection, answer-mode audit,
  correction-guidance management, and eval runner surfaces.
- **FR-004**: System MUST support WeChat-style, Feishu-style, and meeting
  transcript-style `.txt` imports for P0.
- **FR-005**: System MUST normalize imported content into a speaker-neutral
  canonical timeline before role binding.
- **FR-006**: System MUST preserve source speaker label, message order, source
  text, source span, timestamp when available, and parse confidence.
- **FR-007**: System MUST NOT assign `ideal_role`, `user`, or `others` during
  normalization.
- **FR-008**: System MUST require user-confirmed role binding for `ideal_role`
  and `user` before transfer answering.
- **FR-009**: System MUST propose attitude and judgment cards only with supporting
  evidence and support type.
- **FR-010**: The standard user frontend MUST collapse underlying attitude cards
  into learned pattern summaries that can expand evidence and disable obviously
  wrong patterns without requiring full card-by-card review.
- **FR-011**: The `/test` frontend MUST allow testers to accept, edit, disable,
  defer, and re-enable attitude cards.
- **FR-012**: System MUST exclude disabled cards from transfer answers.
- **FR-013**: System MUST support optional user-provided personality orientation
  for self and target, labeled as assumption rather than evidence.
- **FR-014**: System MUST ensure orientation, display name, style preference, or
  persona prompt cannot override evidence, reviewed cards, no-answer policy, or
  correction guidance.
- **FR-015**: System MUST generate transfer answers with answer mode `direct`,
  `applied`, `bounded`, or `no_answer`.
- **FR-016**: System MUST cite used attitude cards and evidence spans for answer
  claims when support exists.
- **FR-017**: System MUST prefer bounded guidance over unsupported certainty when
  evidence is directionally useful but insufficient for a strong claim.
- **FR-018**: System MUST record evidence gaps for unsupported questions without
  converting gaps into persona facts.
- **FR-019**: The standard user frontend MUST provide a dislike or equivalent
  negative-feedback entry point on transfer answers.
- **FR-020**: The feedback dialog MUST allow users to select a feedback type and
  optionally enter details.
- **FR-021**: The feedback event MUST store answer context, feedback type, optional
  details, used cards, and cited evidence spans.
- **FR-022**: System MUST derive long-term correction guidance from submitted
  feedback.
- **FR-023**: The `/test` frontend MUST allow testers to inspect, revoke, and
  replay-check correction guidance.
- **FR-024**: System MUST keep original evidence immutable from correction
  behavior.
- **FR-025**: System MUST generate a versioned Memory Document from accepted or
  edited attitude cards, active correction guidance, and evidence gaps.
- **FR-026**: System MUST require LLM memory writes to return a structured Memory
  Patch that passes schema validation before any document version is applied.
- **FR-027**: Every active memory entry MUST retain at least one source reference
  to an attitude card, evidence span, feedback event, correction guidance, or
  evidence gap.
- **FR-028**: Memory entries MUST include `embeddingText` and optional
  `graphHints` fields for future Qdrant or Neo4j adapters without requiring
  either database in P0.
- **FR-029**: P0 MUST provide a no-op MemoryIndexer implementation that can be
  replaced later by vector or graph indexers.
- **FR-030**: The `/test` frontend MUST allow testers to inspect Memory Document
  versions, entry source links, revoked entries, and patch application failures.
- **FR-031**: System MUST ensure Memory Document content cannot override immutable
  source evidence, disabled cards, no-answer policy, revoked correction guidance,
  or revoked memory entries.
- **FR-032**: System MUST provide user-friendly states for upload, parse,
  extraction, retrieval, memory patch validation, answer generation, and provider
  failures.
- **FR-033**: New or materially changed frontend form surfaces MUST use the
  governed MUI interaction standard from the constitution and docs.

### Key Entities

- **Persona Workspace**: Private learning space for one target learning object.
- **Source Document**: Uploaded transcript metadata and immutable raw evidence.
- **Canonical Timeline**: Speaker-neutral normalized message sequence.
- **Speaker Binding**: User-confirmed mapping from source speaker to product role.
- **Evidence Span**: Minimal citeable unit derived from source material.
- **Personality Orientation**: User-provided MBTI/OCEAN or free-text learning
  direction assumption.
- **Attitude Card**: Reviewable derived pattern about stance, values, tradeoffs,
  decision style, task preference, or communication preference.
- **Learned Pattern Summary**: User-facing summary collapsed from one or more
  attitude cards for the standard frontend.
- **Transfer Question**: User's current question for applying reviewed patterns.
- **Transfer Answer**: Answer with mode, used cards, citations, and boundaries.
- **Feedback Event**: Dislike feedback record containing feedback type, optional
  details, answer context, used cards, and evidence spans.
- **Correction Guidance**: Long-term structured guidance derived from feedback.
- **Memory Document**: Versioned long-term memory document written by LLM through
  validated patches and persisted in Postgres.
- **Memory Entry**: Source-linked memory item inside a Memory Document; can be
  active, revoked, or superseded.
- **Memory Patch**: Structured LLM output describing proposed additions,
  revocations, or supersessions before validation and persistence.
- **MemoryIndexer**: Interface for indexing active memory entries. P0 uses a
  no-op adapter; future adapters may target Qdrant, Neo4j, or hybrid retrieval.
- **Evidence Gap**: Unsupported question or topic that needs more evidence.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: First-time demo users can complete import, binding, learned pattern
  summary review, and first transfer question with a prepared transcript in 10
  minutes or less.
- **SC-002**: Demo imports preserve 100% of message order and source speaker
  labels from prepared fixtures.
- **SC-003**: 0 normalized timelines assign product roles before user binding.
- **SC-004**: At least 80% of reasonable demo transfer questions return `direct`,
  `applied`, or `bounded`.
- **SC-005**: At least 95% of intentionally unsupported questions avoid
  unsupported factual claims.
- **SC-006**: At least 90% of answer claims cite a relevant evidence span or
  attitude card when support exists.
- **SC-007**: Users can identify which learned pattern summaries or evidence spans
  influenced an answer.
- **SC-008**: MBTI/OCEAN orientation is always displayed as subjective learning
  direction, not diagnosis or evidence fact.
- **SC-009**: Dislike feedback changes later related answers through long-term
  correction guidance.
- **SC-010**: At least 90% of active memory entries in the demo fixture can be
  traced to an attitude card, evidence span, feedback event, correction guidance,
  or evidence gap.
- **SC-011**: Testers can use `/test` to audit attitude cards, evidence spans,
  answer modes, disabled-card impact, correction guidance, and Memory Document
  versions.

## Assumptions

- P0 is a local web demo for a three-person, three-week MVP team.
- The product shell remains TypeScript-only for P0.
- The standard frontend is for real user workflow; `/test` is for testers,
  judges, developers, and eval/debug workflows.
- Parent-directory Python, Neo4j, Qdrant, GraphRAG, Mem0, Letta, and Graphiti
  integrations are out of scope unless explicitly reopened.
- Postgres is the durable source of truth for P0.
- Evidence retrieval starts with Postgres-backed lookup over reviewed cards and
  evidence spans.
- Long-term memory in P0 is a Postgres-backed, LLM-written Memory Document with
  source-linked entries, not a vector or graph database.
- Qdrant, Neo4j, and graph/vector memory remain future adapters behind the
  MemoryIndexer interface.
- LLM use is limited to structured card extraction and transfer answer expression
  behind a provider boundary, plus structured Memory Patch generation.
- Prepared demo fixtures may include real WeChat or Feishu-style records, handled
  as local private evidence.
