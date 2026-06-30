# Feature Specification: Provider and Tool Surface Registry

**Feature Branch**: `011-provider-tool-surface-registry`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 11: implement provider prompt, response schema, tool surface, and DeepAgent configuration registry from `docs/persona_memory_v10/architecture/08-prompt-tool-surface-registry.md` and `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md`.

## User Scenarios & Testing

### User Story 1 - Resolve Registered Provider and Tool Surfaces (Priority: P1)

Backend workflow and chat runtime code can resolve canonical surface metadata by stable repository-owned ids.

**Why this priority**: Task 12 extraction and later Persona Chat must not embed prompt/schema literals in API routes, workers, or ad hoc external prompt tags.

**Independent Test**: Provider-surface tests assert one active entry exists for every P0 architecture surface and that every tool references registered prompt/schema ids.

**Acceptance Scenarios**:

1. **Given** a known surface id, **When** the registry is queried, **Then** it returns the tool name, version, schema ids, parser ref, allowed callers, write permission, redaction policy, and optional prompt template id.
2. **Given** a missing surface id, **When** the registry is queried, **Then** it returns no entry without falling back to mutable external tags.

---

### User Story 2 - Enforce Caller and Prompt Governance (Priority: P1)

Runtime code can verify whether a caller may use a surface and whether the registry remains repository-controlled.

**Why this priority**: Ordinary Persona Chat must not call workflow write tools, final reply generation must not self-assign reply status, and production prompts must not resolve by mutable external tags.

**Independent Test**: Provider-surface tests reject Persona Chat access to workflow-control surfaces, verify final reply schema excludes `replyStatus`, and prove prompt/config references are immutable ids.

**Acceptance Scenarios**:

1. **Given** an ordinary Persona Chat caller, **When** it checks a workflow-control surface, **Then** the registry denies access.
2. **Given** final reply generation, **When** response schema metadata is inspected, **Then** the schema exposes only final message fields and no reply-status field.

### Edge Cases

- This slice must not perform provider requests, extraction, merge, version save, DB writes, or BullMQ publication.
- Registry entries must not contain API keys, base URLs, mutable prompt tags, or externally-controlled aliases.
- Model-facing JSON schemas must use closed objects and must not expose backend-owned ids or lifecycle/status fields.

## Requirements

### Functional Requirements

- **FR-001**: `packages/provider-surface` MUST export typed registry entries for prompt templates, response schemas, tool surfaces, and DeepAgent configs.
- **FR-002**: Registry MUST include the active surfaces required by architecture docs for profile build, profile read tools, reply-status, final reply, workflow control, and agent chat import.
- **FR-003**: Tool surface entries MUST include stable surface id, tool name, version, input schema id, output schema id, policy version, parser ref, allowed callers, DB write permission, and redaction policy.
- **FR-004**: Provider prompt entries MUST use repository-owned prompt ids and MUST NOT include mutable external prompt tags.
- **FR-005**: Response schema entries MUST reference contracts parsers and closed JSON schemas for model-facing outputs.
- **FR-006**: DeepAgent config entries MUST reference registered prompt/tool/schema ids and MUST NOT own product truth.
- **FR-007**: Helper functions MUST support listing and resolving registry entries and checking caller permission.
- **FR-008**: Tests MUST cover required surface completeness, caller permission boundaries, prompt/schema reference integrity, and final reply status exclusion.
- **FR-009**: Module README MUST list current files, business logic, dependencies, and consumers.

### Key Entities

- **ToolSurfaceEntry**: Canonical metadata for one callable runtime surface.
- **ProviderPromptTemplateEntry**: Repository-controlled prompt template metadata and text.
- **ProviderResponseSchemaEntry**: JSON schema metadata plus contracts parser reference.
- **DeepAgentConfigEntry**: Repository-controlled DeepAgent configuration metadata.
- **CallerContext**: Runtime caller bucket used for access checks.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Provider-surface tests pass and assert registry completeness for Task 11 surfaces.
- **SC-002**: `pnpm provider-surface:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-003**: Provider gate records `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` presence without printing secrets and confirms `/responses` returns completed text.
- **SC-004**: Scans show no provider request code, no DB/product memory writes, no `/test`, no manual DTO builder, and no mutable prompt tag markers in touched implementation files.

## Assumptions

- Actual provider execution starts in Task 12; Task 11 only registers provider-facing surfaces and helper policy checks.
- Existing `packages/contracts` DTOs provide parser references for candidate observations, profile patch signals, reply status decisions, and final chat output.
- `packages/deepagent-runtime` will consume this registry in later Persona Chat tasks.
