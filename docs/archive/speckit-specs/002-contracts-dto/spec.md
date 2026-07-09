# Feature Specification: Contracts and DTOs

**Feature Branch**: `002-contracts-dto`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 2: implement contracts and DTOs from `docs/persona_memory_v10/product/PRD_v10.md` and `docs/persona_memory_v10/architecture/01-contracts-dto.md`.

## User Scenarios & Testing

### User Story 1 - Parse Canonical Product DTOs (Priority: P1)

Downstream API, worker, web, and runtime packages can import one contracts package and validate canonical PersonaMemory v10 product DTOs with Zod before accepting data across module boundaries.

**Why this priority**: Every later slice depends on shared DTO parser authority before API routes, queue payloads, persistence repositories, and tool surfaces can safely exchange data.

**Independent Test**: Unit tests parse representative valid source, role, binding, profile, version, chat, and transcript DTOs through exported Zod schemas and reject structurally invalid values.

**Acceptance Scenarios**:

1. **Given** valid PersonaMemory DTO payloads, **When** package consumers parse them, **Then** exported Zod schemas return typed data without requiring API, DB, worker, or UI modules.
2. **Given** invalid enum values or missing required fields, **When** package consumers parse them, **Then** exported Zod schemas reject the payload.

---

### User Story 2 - Enforce LLM-Facing DTO Gates (Priority: P1)

Provider-facing and final-output DTOs are constrained so model-authored output remains narrow and cannot include backend-owned fields or lifecycle decisions.

**Why this priority**: Profile extraction and Persona Chat will depend on these gates to prevent providers from authoring IDs, status, role class, evidence refs, profile sections, or persistence state.

**Independent Test**: Gate tests inspect LLM-facing DTO metadata and strict schemas to prove each DTO has no more than three model-authored string concepts, no more than eight top-level fields, and rejects forbidden backend-owned fields.

**Acceptance Scenarios**:

1. **Given** each LLM-facing DTO metadata entry, **When** gate tests evaluate width and ownership constraints, **Then** the DTO satisfies the v10 limits.
2. **Given** a model output with forbidden backend-owned fields, **When** it is parsed by an LLM-facing strict schema, **Then** parsing fails.

---

### User Story 3 - Document Field Ownership and Consumers (Priority: P2)

Engineers can inspect the contracts package and README to understand which fields are owned by model, tool, orchestrator, validator, merger, database, user action, or policy.

**Why this priority**: Backend-owned DTOs may exceed eight fields only when ownership, producers, consumers, non-consumers, and quality gates are documented.

**Independent Test**: Metadata tests prove every backend-owned DTO registered in the contracts package has field ownership for all listed top-level fields.

**Acceptance Scenarios**:

1. **Given** a backend-owned DTO registration, **When** tests inspect its field ownership matrix, **Then** every top-level field has an allowed owner.
2. **Given** package users open `packages/contracts/README.md`, **When** they review the module inventory, **Then** current code files, business logic, dependencies, and consumers are listed.

### Edge Cases

- LLM-facing schemas reject otherwise plausible model outputs that contain backend ids, timestamps, lifecycle, validation status, role class, reply status, profile sections, or persistence fields.
- `PersonaReplyStatus` is available as an enum for tool-owned decisions, but `PersonaChatFinalOutput` cannot output or overwrite it.
- `PersonaDocument` remains backend-owned and top-level width is capped at eight fields.
- Deprecated concepts `PersonaSnapshot`, `EvidenceGap`, and `PersonaAnswerMode` are not exported as product DTOs.

## Requirements

### Functional Requirements

- **FR-001**: The contracts package MUST export Zod schemas and TypeScript types for PersonaMemory v10 ids, enums, source, speaker, role, binding, profile build, PersonaDocument, version, restore audit, Persona Chat, and agent chat transcript DTOs.
- **FR-002**: The package MUST export LLM-facing DTO gate metadata for each direct LLM-facing DTO.
- **FR-003**: LLM-facing DTO tests MUST enforce at most three model-authored string concepts and at most eight top-level fields.
- **FR-004**: LLM-facing schemas MUST reject forbidden backend-owned fields through strict object parsing.
- **FR-005**: The package MUST export field ownership metadata for backend-owned DTOs that exceed direct LLM-facing width.
- **FR-006**: Tests MUST prove registered backend-owned DTO ownership metadata covers all registered top-level fields.
- **FR-007**: `PersonaReplyStatus` MUST be tool-owned through `ReplyStatusDecision`; `PersonaChatFinalOutput` MUST NOT contain status.
- **FR-008**: Deprecated DTO names MUST NOT be exported as P0 product contracts.
- **FR-009**: `packages/contracts/README.md` MUST stay current with files, implemented logic, dependencies, and consumers.

### Key Entities

- **CandidateObservation**: Narrow candidate provider output containing a claim, evidence pointers, and optional scope hints; candidate only, never accepted memory directly.
- **PersonaChatFinalOutput**: Final response model output containing message text and optional action hint, without reply status.
- **ReplyStatusDecision**: Tool-owned branch decision used before final response generation.
- **PersonaDocument**: Backend-owned commit-pinned five-domain profile snapshot for a target role.
- **FieldOwnershipMetadata**: Contract metadata proving who owns each DTO field.

## Success Criteria

### Measurable Outcomes

- **SC-001**: `pnpm typecheck` passes with all contract schemas and exported types.
- **SC-002**: `pnpm test` passes with DTO width, forbidden-field, parse, and ownership coverage tests.
- **SC-003**: `pnpm lint` passes with the contracts implementation.
- **SC-004**: `git diff --check` passes.

## Assumptions

- Task 2 does not implement API routes, DB schemas, worker payload publication, provider calls, DeepAgent orchestration, or UI.
- Zod is the only runtime parser dependency introduced in this slice.
- Provider health is not required for this slice because no provider-backed behavior is executed.

