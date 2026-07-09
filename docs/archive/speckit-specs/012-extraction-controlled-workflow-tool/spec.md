# Feature Specification: Extraction as Controlled Workflow Tool

**Feature Branch**: `012-extraction-controlled-workflow-tool`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 12: implement provider-backed profile extraction as a controlled workflow tool from `docs/persona_memory_v10/architecture/05-profile-build-workflow.md` and `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md`.

## User Scenarios & Testing

### User Story 1 - Run Extraction Through Registered Provider Surface (Priority: P1)

The profile build worker can prepare a run-scoped extraction request from canonical messages, use the registered prompt/schema ids, parse narrow provider output, and persist provider trace.

**Why this priority**: Merge and version save must consume verified candidate signals later, and provider output must never directly become product memory.

**Independent Test**: Worker test uses an injected external-provider boundary returning narrow extraction JSON, then verifies provider trace, extract step, and workflow toolcall rows are persisted.

**Acceptance Scenarios**:

1. **Given** a running profile build run with canonical messages, **When** extraction runs, **Then** the worker uses `profile.extract.signal.v1` prompt/schema metadata and records a provider trace with parsed candidate signals.
2. **Given** invalid provider output, **When** extraction parsing fails, **Then** provider trace records rejected output and no observation, evidence, PersonaDocument, PersonaVersionCommit, or PersonaHead rows are written.

### Edge Cases

- Provider output must not include backend ids, role ids, source document ids, commit ids, role class, evidence ref ids, lifecycle, validation status, reply status, PersonaDocument, or DB rows.
- Extraction can write provider traces and extraction step/toolcall summaries only.
- Tests may mock only the external provider boundary.

## Requirements

### Functional Requirements

- **FR-001**: Contracts MUST expose a provider trace DTO and an extraction signal-set parser.
- **FR-002**: DB repository MUST prepare redacted extraction input from a running profile build run and canonical messages.
- **FR-003**: DB repository MUST record provider trace, extract step status, and workflow toolcall status transactionally.
- **FR-004**: Worker MUST expose an injectable provider boundary for profile extraction.
- **FR-005**: Worker extraction service MUST use `packages/provider-surface` registry ids for prompt, schema, and surface metadata.
- **FR-006**: Provider client MUST load `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` without printing secrets and parse text from Responses API output content.
- **FR-007**: Invalid provider output MUST be rejected and traced without writing product memory.
- **FR-008**: Tests MUST prove successful extraction trace persistence and rejected output behavior.

## Success Criteria

- **SC-001**: `pnpm contracts:check`, `pnpm db:check`, `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Provider gate confirms configured `/responses` endpoint before coding.
- **SC-003**: Scans show no PersonaDocument, PersonaVersionCommit, PersonaHead, evidence ref, or observation writes in Task 12 implementation.

## Assumptions

- Task 10 already creates running profile build skeleton state.
- Task 11 registry exposes `profile.extract.signal.v1`, prompt, and schema metadata.
- Verification, evidence refs, observation records, merge, and version save remain later tasks.
