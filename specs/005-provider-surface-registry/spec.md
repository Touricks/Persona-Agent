# Feature Specification: Provider Surface Registry

**Feature Branch**: `005-provider-surface-registry`

**Created**: 2026-06-27

**Status**: Draft

**Input**: User description: "Centralize provider prompt templates and provider JSON schema registry in packages/provider-surface for debugging and drift control. The registry should let maintainers inspect every provider call's prompt template and provider-facing schema in a specific file, while keeping contracts as the runtime DTO authority."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Inspect Provider Surfaces In One Place (Priority: P1)

As a maintainer debugging provider behavior, I can open a registry under `packages/provider-surface` and see every provider-backed call, its prompt template, schema name, provider-facing JSON schema, policy/schema version, consumer, and runtime parser link.

**Why this priority**: The current implementation hides provider prompt text and provider JSON schema construction inside `packages/ai` request builders, which makes prompt/schema drift harder to audit.

**Independent Test**: Can be tested by importing the registry and asserting it contains entries for all currently implemented provider-backed runtime paths.

**Acceptance Scenarios**:

1. **Given** the repository has provider-backed window extraction and persona answer code, **When** a maintainer opens the registry, **Then** they can identify each provider call and its prompt/schema pair without reading worker or route orchestration code.
2. **Given** a provider call is added or renamed, **When** tests run, **Then** registry coverage tests fail unless the new provider surface is registered.

---

### User Story 2 - Reuse Registry In AI Request Builders (Priority: P2)

As an implementer, I can build Responses API requests from the shared registry instead of duplicating prompt/schema literals in request builder files.

**Why this priority**: Centralized inspection is only reliable if runtime request builders consume the same registry entries that maintainers inspect.

**Independent Test**: Can be tested by asserting existing window extraction and persona answer request builders produce the same shape while reading prompt and JSON schema from the registry.

**Acceptance Scenarios**:

1. **Given** the registry exposes a `window_extraction.core` entry, **When** `buildWindowExtractionRequest` builds a core request, **Then** it uses the registry prompt and JSON schema for that domain.
2. **Given** the registry exposes `persona_grounded_answer`, **When** `buildPersonaGroundedAnswerRequest` builds an answer request, **Then** it uses the registry prompt and JSON schema for answer output.

---

### User Story 3 - Preserve Contracts As Runtime Authority (Priority: P3)

As a maintainer, I can distinguish provider-facing JSON schema from Zod DTO validation so that `packages/contracts` remains the runtime validation authority.

**Why this priority**: Moving all schemas into a shared package would create drift risk between API/worker contracts and provider request schemas.

**Independent Test**: Can be tested by verifying provider output parsing still imports Zod schemas from `@persona-agent/contracts`, while `@persona-agent/provider-surface` owns only provider-facing registry metadata and JSON schema objects.

**Acceptance Scenarios**:

1. **Given** a provider output contains unknown fields, **When** the parser runs, **Then** `packages/contracts` strict Zod schemas still reject it.
2. **Given** a provider JSON schema exists in `packages/provider-surface`, **When** it is consumed by `packages/ai`, **Then** it does not replace or fork the runtime DTO schema in `packages/contracts`.

### Edge Cases

- Registry and runtime parser drift: a registry entry's JSON schema must map to a runtime parser/schema reference and tests must catch missing mapping.
- Misnamed "tool schema": current runtime does not use function/tool calling; the feature must call these provider JSON schemas unless a future spec introduces actual tool calls.
- Provider unavailable: this feature changes provider-facing code organization and must still run provider health checks before implementation touches provider-backed runtime behavior.
- Circular imports: `packages/provider-surface` must not import `packages/ai`, `apps/api`, `apps/worker`, `packages/db`, or `packages/ui`.
- Contract authority drift: `packages/provider-surface` must not become the source of truth for DTO validation, API envelopes, queue payloads, or persistence rows.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST introduce a `packages/provider-surface` workspace package for provider surface registry artifacts.
- **FR-002**: System MUST expose provider prompt templates as inspectable domain modules under `packages/provider-surface/src/prompts/`.
- **FR-003**: System MUST expose provider-facing JSON schema objects as inspectable domain modules under `packages/provider-surface/src/schemas/`.
- **FR-004**: System MUST expose a provider call registry that maps each provider call id to prompt template, JSON schema, schema name, schema version, policy version, consumer, and runtime parser/schema reference.
- **FR-005**: Registry MUST include all currently implemented provider-backed calls: five window extraction domains and persona grounded answer.
- **FR-006**: Existing request builders in `packages/ai` MUST consume registry prompt/schema entries instead of owning duplicate provider prompt or JSON schema literals.
- **FR-007**: Runtime output validation MUST continue to use `packages/contracts` Zod schemas as the authoritative parser boundary.
- **FR-008**: The feature MUST NOT introduce function/tool calling runtime behavior unless a later spec explicitly adds it.
- **FR-009**: The feature MUST NOT move API, queue payload, DB row, or UI contracts into `packages/provider-surface`.
- **FR-010**: Implementation MUST update README inventory for every changed direct module under `packages/` or `apps/`.
- **FR-011**: Before implementation touches provider-backed request builders, active provider health MUST be checked through `pnpm check:provider` using `.env` or `.env.local` values.
- **FR-012**: Tests MUST prove registry coverage, request builder reuse, runtime parser authority, and no provider surface drift for current provider-backed calls.

For provider-facing workflows, implementation must reference `docs/reference/README.md` and `docs/reference/responseAPI_example/` and must not embed secrets.

### Key Entities

- **ProviderCallId**: Stable identifier for a provider-backed runtime call, such as `window_extraction.core` or `persona_grounded_answer`.
- **ProviderPromptTemplate**: Static instruction template used to build a provider request. It may contain text and metadata but must not read environment variables or runtime state.
- **ProviderJsonSchemaDefinition**: Provider-facing JSON schema object used in Responses API `text.format.schema`. It is optimized for provider output shape control and does not replace Zod runtime validation.
- **ProviderSurfaceRegistryEntry**: Inspectable mapping that connects call id, schema name, prompt template, provider JSON schema, version metadata, consumer, and runtime parser/schema reference.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A maintainer can inspect every current provider prompt/schema pair by opening files under `packages/provider-surface/src/prompts/`, `packages/provider-surface/src/schemas/`, and `packages/provider-surface/src/registry.ts`.
- **SC-002**: Registry coverage tests fail if any implemented provider-backed call is not registered.
- **SC-003**: Existing window extraction and persona answer request builder tests pass while asserting registry-sourced prompt/schema usage.
- **SC-004**: Provider forbidden-field contract tests continue to reject `confidence`, `stability`, `timeScope`, free `dimension`, `subjectPersonId`, `status`, generated ids, and unknown fields.
- **SC-005**: `pnpm typecheck`, `pnpm test`, `pnpm lint`, and provider-specific targeted tests pass after implementation.

## Assumptions

- `packages/provider-surface` is a private workspace package, not a published public SDK.
- The feature is a code organization and drift-control slice; it does not add new provider capabilities.
- Current provider calls are Responses API JSON-schema calls, not function/tool-calling calls.
- `packages/contracts` remains the authoritative runtime DTO and parser package.
- `packages/ai` remains the provider client/request-builder package.
- No frontend UI changes are expected for this slice.
