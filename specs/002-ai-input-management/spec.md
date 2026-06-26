# Feature Specification: AI Input Management Package

**Feature Branch**: `002-ai-input-management`

**Created**: 2026-06-20

**Status**: Draft

**Input**: User description: "将以上迁移计划写入002，新的功能需求如下，禁止使用hardcode的mock接口作为交付内容。此外，在AGENTS.md中追加，对于后续端到端测试,若.env.local接口正常，必须使用提供的接口进行测试"

## User Scenarios & Testing

### User Story 1 - Centralize LLM Inputs (Priority: P1)

As an AI/retrieval developer, I want all LLM-facing request templates, prompt
messages, response names, temperatures, and demo/eval input fixtures managed from
one package so I can test and change them without editing worker, API, or UI
runtime code.

**Why this priority**: The current P0 implementation has deterministic text and
demo records in multiple places that will become LLM input surfaces. Centralizing
them is required before provider-backed extraction, answer generation, memory
patch writing, or demos can be managed safely.

**Independent Test**: Import request builders and fixtures from the new AI input
package and verify attitude-card extraction, transfer answer composition,
correction guidance, memory patch, demo, and eval inputs can be built without
inline prompt strings or page-local demo records.

**Acceptance Scenarios**:

1. **Given** an extraction job needs provider input, **When** it builds its
   structured request, **Then** prompt messages, response name, temperature, and
   metadata come from the AI package rather than inline worker strings.
2. **Given** a transfer-answer flow needs provider input, **When** it builds its
   request, **Then** reviewed cards, evidence spans, active corrections, memory
   entries, and answer-mode policy are converted through an AI package request
   builder while evidence/no-answer rules remain outside provider output.
3. **Given** a Memory Document write runs, **When** it builds Memory Patch input,
   **Then** provider request templates and example patches are imported from the
   AI package and validated against contracts before persistence.

---

### User Story 2 - Demo Fixtures Are Explicit Assets (Priority: P2)

As a demo owner, I want prepared transcripts, card/evidence samples, memory audit
records, evidence gaps, and transfer-question eval sets stored as named fixture
assets so demos can switch scenarios without changing page code.

**Why this priority**: Demo and `/test` pages currently embed representative data
near UI code. That makes demo management brittle and makes it hard to distinguish
fixtures from product logic.

**Independent Test**: Run the existing `/workspaces` and `/test` pages using
fixtures imported from the AI package; changing a fixture name should update the
demo scenario without editing UI component logic.

**Acceptance Scenarios**:

1. **Given** a tester opens a demo workspace, **When** the page loads, **Then** the
   transcript, cards, evidence spans, answer sample, corrections, memory entries,
   and gaps come from named fixture modules.
2. **Given** a tester chooses a different fixture set in code or test setup,
   **When** Playwright runs, **Then** the browser validates the selected scenario
   without hardcoded page-local records.

---

### User Story 3 - No Hardcoded Mock Interfaces In Deliverables (Priority: P3)

As a product owner, I want final delivered provider flows to use the configured
LLM/provider interface when available, and fail visibly when unavailable, so the
team does not accidentally ship mock-only behavior as production functionality.

**Why this priority**: Hardcoded mock provider interfaces are useful for unit
tests, but they cannot be accepted as delivered feature behavior.

**Independent Test**: With a valid `.env.local` provider configuration, run an
end-to-end scenario and verify provider-backed request execution is used; with no
healthy provider configuration, unit tests may use explicit fixtures/mocks but
E2E must report the provider requirement rather than silently using a mock.

**Acceptance Scenarios**:

1. **Given** `.env.local` contains a healthy provider endpoint and credentials,
   **When** E2E tests run provider-backed scenarios, **Then** they call the
   provided interface and record provider trace metadata.
2. **Given** `.env.local` is missing or the provider health check fails, **When**
   E2E tests run, **Then** provider-backed tests are skipped or fail with an
   explicit provider-unavailable reason, not a hidden hardcoded mock response.
3. **Given** a mock provider is used in unit tests, **When** code is reviewed,
   **Then** the mock is declared as a test fixture and cannot be selected by the
   production/demo runtime path.

### Edge Cases

- `.env.local` exists but provider credentials are invalid or the model is not
  available.
- Provider health check succeeds, but a structured response fails schema
  validation.
- A fixture contains realistic transcript content that must remain speaker-neutral
  until binding.
- A demo page imports fixture data but accidentally mutates it during interaction.
- A future prompt template tries to include orientation assumptions as evidence
  facts.

## Requirements

### Functional Requirements

- **FR-001**: System MUST add a dedicated AI input package under `packages/ai`
  that owns LLM request templates, prompt messages, provider request builders,
  demo fixtures, and eval fixtures.
- **FR-002**: System MUST move LLM-facing hardcoded strings currently embedded in
  persona-core policies or worker request construction into the AI input package.
- **FR-003**: System MUST move UI demo and `/test` fixture records out of page
  files into named fixture modules under the AI input package.
- **FR-004**: System MUST keep evidence-first product rules, answer-mode policy,
  orientation override policy, memory validation, and contract schemas outside
  prompt templates so provider output cannot override them.
- **FR-005**: System MUST expose typed request builders for attitude-card
  extraction, transfer-answer expression, correction guidance derivation, and
  memory patch generation.
- **FR-006**: System MUST expose typed fixture sets for demo workspace flow,
  card audit, correction audit, memory audit, evidence-gap audit, and
  transfer-question eval.
- **FR-007**: System MUST prohibit hardcoded mock provider interfaces as delivered
  runtime behavior. Mocks may exist only in unit/integration tests with explicit
  test fixture naming.
- **FR-008**: System MUST provide a provider health/configuration check for E2E
  tests that detects whether `.env.local` has a usable interface.
- **FR-009**: If `.env.local` provider interface is healthy, E2E tests that cover
  provider-backed behavior MUST use the provided interface rather than a mock.
- **FR-010**: If `.env.local` provider interface is unavailable, E2E tests MUST
  skip or fail with an explicit reason and MUST NOT silently fall back to a
  hardcoded mock.
- **FR-011**: System MUST include validation that no production/demo module imports
  a test-only mock provider.
- **FR-012**: System MUST document fixture switching and provider-backed E2E
  execution in quickstart guidance.

### Key Entities

- **AI Input Package**: The package boundary that owns prompt templates, provider
  request builders, demo fixtures, and eval fixtures.
- **Prompt Template**: A typed description of LLM messages, response name,
  temperature, metadata, and expected output contract.
- **Provider Request Builder**: A function that converts product records into a
  structured provider request without changing evidence-first rules.
- **Demo Fixture Set**: Named demo data for workspace, cards, corrections, memory,
  evidence gaps, and transfer questions.
- **Provider Environment Profile**: The `.env.local`-derived health/config object
  used by E2E tests to decide whether real provider-backed scenarios can run.
- **Mock Provider Fixture**: A test-only fake provider that is never reachable
  from production/demo runtime paths.

## Success Criteria

### Measurable Outcomes

- **SC-001**: 100% of LLM-facing request templates and demo fixture records named
  in this feature are imported from `packages/ai`.
- **SC-002**: Production/demo source search finds no inline hardcoded mock
  provider responses in `apps/*` or `packages/persona-core`.
- **SC-003**: Provider-backed E2E tests use the `.env.local` interface when the
  health check passes.
- **SC-004**: Unit/integration tests can run deterministically with explicit
  test-only mock providers or fixtures.
- **SC-005**: Changing a named demo fixture updates the demo/test page scenario
  without changing UI page code.

## Assumptions

- Existing TypeScript monorepo package patterns under `packages/*` remain the
  implementation model.
- The exact provider environment variable names may be finalized during tasks,
  but provider-backed E2E must read `.env.local`.
- `packages/contracts` remains the source of Zod schemas and shared DTOs.
- `packages/persona-core` remains the owner of deterministic evidence-first
  product rules.
