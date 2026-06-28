# Feature Specification: Local Developer Trace Workspace

**Feature Branch**: `006-local-dev-trace-workspace`

**Created**: 2026-06-27

**Status**: Draft

**Input**: User description: "Before final acceptance, add a developer trace system. A user can select a local directory as a workspace; the system creates `.persona/` with `trace/` and `dialogue/`. `trace/` stores every model access metadata including input, output, model name, latency, and token usage as JSONL. `dialogue/` stores each submitted dialogue record and its normalized copy under `dialogue/{timestamp}/`. Prefer Pino for manageable structured logging. Do not create new prompt/schema versions unless explicitly required."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Capture Provider Calls Locally (Priority: P1)

As a developer debugging provider-backed behavior, I can select a local directory for Persona Agent debug artifacts and inspect every external model call as append-only JSONL records under `{selectedWorkspace}/.persona/trace/`.

**Why this priority**: Provider extraction and answer behavior are difficult to verify from UI state alone. Developers need a local, reproducible record of model inputs, outputs, latency, token usage, and provider surface identifiers without querying database internals.

**Independent Test**: Configure a temporary local workspace directory, trigger one provider-backed call through the runtime path, then verify a JSONL trace record exists with required metadata, redacted secrets, and the actual request/response payload captured for developer inspection.

**Acceptance Scenarios**:

1. **Given** local trace is enabled and a writable workspace directory is configured, **When** the worker performs a provider-backed window extraction, **Then** `.persona/trace/model-calls.jsonl` contains one valid JSON object line for that call.
2. **Given** the provider call succeeds, **When** the trace record is inspected, **Then** it includes timestamp, trace id, correlation id when available, provider surface id, prompt template id, JSON schema id/name already used by runtime, model name, latency, token usage when reported, input, output, and status.
3. **Given** the provider call fails or returns invalid output, **When** the trace record is inspected, **Then** it includes the failure status and redacted diagnostic details without API keys or secret headers.

---

### User Story 2 - Snapshot Imported Dialogue Locally (Priority: P2)

As a developer debugging import and normalization, I can inspect each submitted dialogue source together with the canonical normalized output that downstream evidence flows consumed.

**Why this priority**: Import bugs are often caused by source format assumptions, speaker normalization, timestamp normalization, or parser behavior. A local snapshot lets developers compare raw submitted content and normalized dialogue without treating database state as the only debug surface.

**Independent Test**: Submit one Feishu text or JSONL dialogue source through the normal import route/job path, then verify a timestamped directory exists under `.persona/dialogue/` containing source metadata and normalized canonical messages.

**Acceptance Scenarios**:

1. **Given** local trace is enabled and a source import succeeds, **When** normalization completes, **Then** `.persona/dialogue/{timestamp}/` contains a manifest and a canonical dialogue artifact for that import.
2. **Given** the import is rejected by parser validation, **When** local trace is enabled, **Then** the dialogue snapshot records the submitted source metadata and rejection reason without creating downstream persona claims.
3. **Given** the source format is Feishu text, **When** the snapshot is written, **Then** the snapshot identifies the import format and parser version or parser name used for normalization.

---

### User Story 3 - Keep Local Debug Trace Separate From Product Audit (Priority: P3)

As a maintainer, I can rely on local trace files for development debugging while product audit state remains owned by Postgres-backed ProviderTrace, AnswerTrace, and `/test` audit surfaces.

**Why this priority**: The PRD already defines product audit and answer/provider trace concepts. The local `.persona/` workspace must not become a second product source of truth or bypass purge/export/security expectations.

**Independent Test**: Enable local trace and run a provider-backed flow, then verify DB-backed trace persistence still occurs where required and local trace can be disabled without breaking product runtime behavior.

**Acceptance Scenarios**:

1. **Given** local trace is disabled, **When** import and provider runtime paths execute, **Then** product DB state and API responses still behave normally.
2. **Given** local trace is enabled, **When** provider trace and answer trace rows are persisted, **Then** local files remain developer-only copies and do not replace DB rows.
3. **Given** a maintainer inspects trace records, **When** provider schema or prompt provenance is needed, **Then** the record uses existing `providerSurfaceId`, `promptTemplateId`, `jsonSchemaId`, and `schemaName`; it does not require a new trace schema version or new prompt/schema version.

### Edge Cases

- Configured workspace path is missing, relative, not writable, or points to a file instead of a directory.
- `.persona/`, `.persona/trace/`, or `.persona/dialogue/` already exists with previous runs.
- Multiple provider calls happen concurrently and append to the same JSONL file.
- Provider response omits token usage.
- Provider call times out or is unavailable before a response body exists.
- Input/output payloads are large enough to make JSONL records hard to inspect.
- Submitted dialogue contains private conversation content; local debug artifacts must be opt-in and clearly local.
- The selected workspace is deleted or permissions change while the API/worker process is running.
- System runs in production-like mode where local filesystem debug artifacts should be disabled by default.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST support an opt-in local trace workspace directory selected through configuration before runtime starts.
- **FR-002**: System MUST create `{selectedWorkspace}/.persona/trace/` and `{selectedWorkspace}/.persona/dialogue/` when local trace is enabled and the selected workspace is writable.
- **FR-003**: System MUST append one JSON object line for each external model access performed by provider-backed runtime code.
- **FR-004**: Each model-call trace record MUST include timestamp, trace id, operation or provider surface id, model name or configured endpoint model reference, latency in milliseconds, status, provider input, provider output or redacted error detail, and token usage when available.
- **FR-005**: Model-call trace records MUST record existing prompt/schema provenance identifiers when available, such as `promptTemplateId`, `jsonSchemaId`, `schemaName`, and provider registry entry id, without creating new prompt or schema versions by default.
- **FR-006**: System MUST NOT add a standalone local trace schema version tag unless a later spec explicitly introduces trace file migration or backward compatibility requirements.
- **FR-007**: System MUST redact API keys, authorization headers, secret environment values, and provider credentials from all local trace records.
- **FR-008**: System MUST write a dialogue snapshot under `.persona/dialogue/{timestamp}/` for each submitted dialogue import after normalization completes or parser rejection is known.
- **FR-009**: Dialogue snapshots MUST include a manifest containing source document id when available, workspace id, import format, parser name or version, source hash when available, normalization status, and created timestamp.
- **FR-010**: Dialogue snapshots MUST include the normalized canonical timeline messages consumed by downstream runtime when normalization succeeds.
- **FR-011**: Local trace MUST be disabled by default unless configuration explicitly enables it.
- **FR-012**: Disabling local trace MUST NOT change API, worker, provider, database, queue, or UI behavior except for the absence of local `.persona/` files.
- **FR-013**: Local trace MUST NOT replace Postgres-backed ProviderTrace, AnswerTrace, `/test` audit data, or any PRD-defined product audit surface.
- **FR-014**: Local trace failures caused by filesystem setup or append errors MUST be reported as developer diagnostics and MUST NOT silently create partial or malformed JSONL records.
- **FR-015**: Provider-backed implementation tasks for this feature MUST still run provider health checks before editing provider call paths, and MUST NOT fall back to canned model responses.
- **FR-016**: Implementation MUST update README inventories for every changed direct module under `apps/` or `packages/`.
- **FR-017**: Tests MUST prove path validation, directory creation, JSONL validity, secret redaction, provider-call trace capture, dialogue snapshot writing, disabled-mode no-op behavior, and separation from DB-backed trace persistence.

For Feishu input, transcript parsing, external API, or provider-facing workflows, implementation must reference `docs/reference/README.md`, `docs/reference/input_example/`, and `docs/reference/responseAPI_example/` without embedding secrets.

### Key Entities *(include if feature involves data)*

- **LocalTraceWorkspace**: User-selected local directory that owns a `.persona/` developer artifact area.
- **TraceDirectory**: `.persona/trace/`, the append-only JSONL area for external model-call records.
- **DialogueDirectory**: `.persona/dialogue/`, the timestamped snapshot area for submitted and normalized dialogue artifacts.
- **ModelCallTraceRecord**: One JSONL object representing a provider/model access, including input, output, latency, token usage, model reference, status, and redacted diagnostics.
- **DialogueSnapshot**: Timestamped folder containing import manifest and normalized canonical dialogue output for one source submission.
- **TraceConfiguration**: Runtime settings that enable or disable local trace and point to the selected workspace directory.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With local trace enabled, one real provider-backed call produces exactly one valid JSONL trace record containing required model, latency, token usage if available, input, output, and status fields.
- **SC-002**: With local trace enabled, one successful dialogue import produces one `.persona/dialogue/{timestamp}/` snapshot containing a manifest and normalized canonical messages.
- **SC-003**: With local trace disabled, the same import/provider flows complete without creating `.persona/trace/` or `.persona/dialogue/` files.
- **SC-004**: Secret scan of generated trace fixtures shows no API key, authorization header, or raw provider credential values.
- **SC-005**: Existing ProviderTrace and AnswerTrace tests continue to pass, proving local trace did not replace product audit persistence.
- **SC-006**: Trace records use existing provider surface and schema identifiers and introduce no new prompt/schema version by default.

## Assumptions

- The initial configuration surface can be environment-based; a browser directory picker is out of scope unless a later frontend spec requests it.
- The trace workspace is local developer data and is not part of product export, purge, or retention semantics in this slice.
- Model inputs and outputs may contain private user content; local trace is opt-in and intended for trusted local development only.
- Existing provider schema ids, schema names, prompt template ids, and policy versions are sufficient for traceability in this slice.
- JSONL trace records may inline input/output for initial debugging. If payload size becomes a problem, a later spec can add sidecar payload references.
- Provider configured by `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` must be available before implementing provider-call tracing.
