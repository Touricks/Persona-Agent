# Research: Local Developer Trace Workspace

**Feature**: `006-local-dev-trace-workspace`

**Date**: 2026-06-27

## Decision: Treat `.persona/` trace as developer observability sidecar

**Rationale**: `docs/prd/PRD_v8.md`, `docs/prd/Appendix_v8.md`, and `docs/core/architecture/domain_v1.md` already define product audit concepts such as ProviderTrace, AnswerTrace, and `/test` audit. The requested `.persona/` workspace is for local debugging before acceptance and should not replace durable product audit state, purge/export semantics, or UI audit contracts.

**Alternatives considered**:

- Replace DB ProviderTrace with filesystem JSONL: rejected because PRD requires persisted audit state and `/test` visibility.
- Add this directly to PRD: rejected for now because the need is developer debugging, not end-user product behavior.
- Store trace files under repository `runtime/`: rejected because the user wants a selectable local workspace and `.persona/` sidecar.

## Decision: Use Pino for model-call JSONL, not for dialogue snapshots

**Rationale**: Pino is already a project dependency and is suited for structured append-only JSONL records. Dialogue snapshots are multi-file artifacts with manifest and canonical dialogue copies, so a dedicated filesystem writer is clearer than forcing them through a logger.

**Alternatives considered**:

- Direct `fs.appendFile` for every model call: workable, but Pino already provides robust structured logging conventions and aligns with existing API/worker logging.
- Pino for every artifact: rejected because timestamped dialogue folders need multiple related files and clearer file lifecycle handling.

## Decision: Add `packages/local-trace`

**Rationale**: The feature should be reusable by API and worker without making `packages/ai` responsible for local filesystem side effects. `packages/local-trace` can own configuration parsing, path safety, redaction, Pino destination creation, JSONL append, and dialogue snapshot writing.

**Alternatives considered**:

- Put local trace inside `packages/ai`: rejected because AI should remain provider client/request-builder code.
- Put local trace inside `apps/worker`: rejected because API source import and persona answer routes also need trace capture.
- Put local trace inside `packages/provider-surface`: rejected because provider-surface is static prompt/schema registry only.

## Decision: No standalone local trace schema version in this slice

**Rationale**: Current provider surfaces already carry version-like identifiers such as `promptTemplateId`, `jsonSchemaId`, `schemaName`, and existing schema/policy identifiers. A local trace file migration story does not exist yet, so a `localTraceSchemaVersion` field would add a second registry without immediate value.

**Alternatives considered**:

- Add `schemaVersion: local-trace.v1`: rejected because the user explicitly questioned the need and current trace requirements do not include migration compatibility.
- Remove all schema provenance: rejected because provider debugging needs to know which existing provider surface/schema was used.

## Decision: Opt-in local trace configuration

**Rationale**: Trace records and dialogue snapshots may include private source conversations, provider inputs, and provider outputs. The feature should be disabled by default and enabled only with explicit local configuration.

**Alternatives considered**:

- Always-on trace in development: rejected because it can write sensitive local artifacts unexpectedly.
- Runtime UI toggle: deferred because this slice has no frontend scope.

## Decision: Runtime integration records after operations know their outcome

**Rationale**: Provider trace records need status, latency, response ids, token usage, and parse/failure state. Dialogue snapshots need parser success/rejection state and canonical messages. Capturing at API/worker runtime boundaries avoids embedding filesystem writes inside low-level provider client or parser code.

**Alternatives considered**:

- Wrap `fetch` globally: rejected because it misses provider surface identifiers and parser status.
- Write trace only from provider client: rejected because import snapshots and product audit separation require higher-level context.

## Reference Material

- `docs/reference/README.md`: reference routing and secret handling rule.
- `docs/reference/input_example/feishu_input.txt`: Feishu-style input shape for dialogue snapshot validation.
- `docs/reference/responseAPI_example/POST.md`: Responses API request shape, model field, output parsing caveats, and credential conventions.
- `docs/reference/responseAPI_example/json_schema/post.md`: JSON-schema structured output request pattern.
