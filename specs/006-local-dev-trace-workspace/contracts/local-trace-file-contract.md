# Contract: Local Trace Files

**Feature**: `006-local-dev-trace-workspace`

**Date**: 2026-06-27

## Directory Contract

When local trace is enabled and `workspaceDirectory` is `/abs/dev-workspace`,
the runtime creates:

```text
/abs/dev-workspace/.persona/
  trace/
    model-calls.jsonl
  dialogue/
    {timestamp}/
      manifest.json
      source.json
      canonical-messages.jsonl
```

`canonical-messages.jsonl` is present only when canonical messages exist.

## Model Call JSONL Record

Each line in `.persona/trace/model-calls.jsonl` MUST be a complete JSON object.
The trace file does not introduce its own `schemaVersion` field in this slice.

Required fields:

- `timestamp`
- `traceId`
- `operation`
- `provider`
- `model`
- `status`
- `input` when full capture is enabled
- `output` or `error` depending on outcome

Optional provenance fields copied from existing runtime surfaces:

- `workspaceId`
- `correlationId`
- `providerSurfaceId`
- `promptTemplateId`
- `jsonSchemaId`
- `schemaName`
- `policyVersion`
- `requestId`
- `providerResponseId`
- `latencyMs`
- `tokenUsage`

Example:

```json
{"timestamp":"2026-06-27T06:30:12.123Z","traceId":"trace_req_123","workspaceId":"ws_test","operation":"window_extraction","providerSurfaceId":"window_extraction.core","promptTemplateId":"window_extraction_core_v1","jsonSchemaId":"core_window_output_v1","schemaName":"core_window_output_v1","provider":"responses_api","model":"ep-redacted","requestId":"req_123","providerResponseId":"resp_123","latencyMs":1420,"tokenUsage":{"totalTokens":980},"status":"succeeded","input":{"schemaName":"core_window_output_v1"},"output":{"id":"resp_123","status":"completed"}}
```

## Redaction Contract

The writer MUST recursively redact keys matching secret-like names before
writing local files:

- `authorization`
- `apiKey`, `api_key`, `api-key`
- `token`
- `secret`
- `password`
- provider credential fields

Redaction value: `"[redacted]"`.

## Dialogue Snapshot Contract

`manifest.json` MUST be valid JSON and contain:

- `timestamp`
- `snapshotId`
- `workspaceId`
- `importFormat`
- `parser`
- `status`

`sourceDocumentId`, `sourceHash`, and `messageCount` SHOULD be present when the
runtime has them.

`canonical-messages.jsonl` MUST contain one canonical timeline message JSON
object per line when normalization succeeds. It MUST NOT contain EvidenceRef,
ObservationRecord, PersonaSnapshot, PersonaDocument, or answer data.
