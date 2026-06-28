# Data Model: Local Developer Trace Workspace

**Feature**: `006-local-dev-trace-workspace`

**Date**: 2026-06-27

## LocalTraceConfiguration

Represents runtime settings for the local trace sidecar.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `enabled` | boolean | yes | Defaults to `false`. |
| `workspaceDirectory` | absolute path string | required when enabled | User-selected local directory. Must not be a file. |
| `captureModelInputOutput` | `"full"` or `"metadata_only"` | no | Initial default is `"full"` for local debugging. |
| `maxInlinePayloadBytes` | number | no | Optional guard for later payload sidecar support; no migration behavior in this slice. |

Validation:

- If `enabled` is false, missing workspace directory is valid.
- If `enabled` is true, workspace directory must be absolute, writable, and safe to create `.persona/` under.
- Configuration must not contain provider credentials in trace output.

## LocalTraceWorkspace

Filesystem root selected by the user for local debug artifacts.

```text
{selectedWorkspace}/.persona/
├── trace/
└── dialogue/
```

Rules:

- The writer creates directories when enabled.
- Existing directories are reused.
- The writer must fail with explicit diagnostics when the path is not writable.

## ModelCallTraceRecord

One append-only JSON object line in `.persona/trace/model-calls.jsonl`.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `timestamp` | ISO datetime string | yes | Time record was written. |
| `traceId` | string | yes | Stable local trace id for the model call. |
| `correlationId` | string | no | Runtime correlation id when available. |
| `workspaceId` | string | no | Product workspace id when available. |
| `operation` | string | yes | Example: `window_extraction` or `persona_grounded_answer`. |
| `providerSurfaceId` | string | no | Existing provider registry id, e.g. `window_extraction.core`. |
| `promptTemplateId` | string | no | Existing prompt template id. |
| `jsonSchemaId` | string | no | Existing provider JSON schema id. |
| `schemaName` | string | no | Existing Responses API schema name. |
| `policyVersion` | string | no | Existing policy identifier when runtime already has one. |
| `provider` | string | yes | Example: `responses_api`. |
| `model` | string | yes | Configured endpoint/model reference, never API key. |
| `requestId` | string | no | Provider or runtime request id. |
| `providerResponseId` | string | no | Provider response id when available. |
| `latencyMs` | number | no | Required when known. |
| `tokenUsage` | object | no | Include `totalTokens` when provider reports usage; may include input/output tokens later if provider exposes them. |
| `status` | `"succeeded"` \| `"failed"` \| `"rejected"` | yes | Runtime outcome. |
| `input` | unknown | yes when full capture | Redacted provider input or request body. |
| `output` | unknown | yes when available | Redacted provider output or parsed error state. |
| `error` | object | no | Redacted code/message/recoverability for failure paths. |

Rules:

- No standalone local trace schema version field in this slice.
- JSONL must be one valid JSON object per line.
- Secret-like keys are redacted recursively.
- Existing provider surface/schema identifiers are copied when available; new prompt/schema versions are not introduced.

## DialogueSnapshot

Timestamped folder under `.persona/dialogue/{timestamp}/` for one submitted source import.

```text
.persona/dialogue/20260627T143012123Z/
├── manifest.json
├── source.json
└── canonical-messages.jsonl
```

### `manifest.json`

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `timestamp` | ISO datetime string | yes | Snapshot creation time. |
| `snapshotId` | string | yes | Filesystem-safe id, usually same timestamp plus source id suffix. |
| `workspaceId` | string | yes | Product workspace id. |
| `sourceDocumentId` | string | no | Present after source id is known. |
| `importFormat` | `"feishu_txt"` \| `"jsonl"` \| `"system_correction_jsonl"` | yes | Existing import format. |
| `parser` | string | yes | Existing parser name or policy id, e.g. `parser-v1`. |
| `sourceHash` | string | no | Existing raw text hash when available. |
| `status` | `"normalized"` \| `"rejected"` | yes | Normalization outcome. |
| `messageCount` | number | no | Present for normalized snapshots. |
| `rejectionReason` | string | no | Present for parser rejection. |

### `source.json`

Contains source metadata and, when full capture is enabled, the submitted text
or structured input used by the import route. This is local private debug data.

### `canonical-messages.jsonl`

One canonical timeline message per line when normalization succeeds. The shape
mirrors existing `CanonicalTimelineMessage` contract fields and does not add
persona claims.

## State Transitions

```text
disabled
  -> no-op

enabled + workspace path valid
  -> ready
  -> model call started
  -> model call succeeded | failed | rejected
  -> append JSONL record

enabled + import submitted
  -> normalization succeeded | rejected
  -> write dialogue snapshot folder
```

Filesystem write failure is a developer diagnostic state. Implementation tasks
must decide whether a specific write failure blocks the current route/job or is
reported through structured logs, but malformed partial JSONL must not be left
behind silently.
