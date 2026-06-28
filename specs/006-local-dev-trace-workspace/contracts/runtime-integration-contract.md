# Contract: Runtime Integration

**Feature**: `006-local-dev-trace-workspace`

**Date**: 2026-06-27

## Configuration

Initial configuration is environment-driven:

| Variable | Required | Meaning |
|----------|----------|---------|
| `PERSONA_LOCAL_TRACE_ENABLED` | no | Enable local `.persona/` trace when `true`. Defaults to disabled. |
| `PERSONA_LOCAL_WORKSPACE_DIR` | required when enabled | Absolute directory where `.persona/` will be created. |
| `PERSONA_LOCAL_TRACE_CAPTURE` | no | `full` or `metadata_only`. Defaults to `full` for local debug. |

Invalid enabled configuration produces an explicit local trace configuration
diagnostic. It must not silently write elsewhere.

## Provider Call Integration

Runtime layers that execute provider-backed calls call the local trace writer
after outcome is known:

```text
build request
-> call provider
-> parse or classify result
-> persist DB ProviderTrace/AnswerTrace when required
-> append local model-call JSONL record when enabled
```

The provider client may return request body, raw response, token usage, latency,
request id, and response id. The local trace writer records those values after
redaction. It does not call the provider itself.

## Dialogue Import Integration

Source import and normalization writes a snapshot after parser success or known
parser rejection:

```text
receive source
-> normalize or reject
-> persist source/canonical messages/import quality when required
-> write local dialogue snapshot when enabled
```

The snapshot mirrors submitted source metadata and canonical timeline messages.
It does not create or modify database rows.

## Disabled Mode

When disabled:

- No `.persona/` directories are created.
- No model-call JSONL lines are appended.
- No dialogue snapshots are written.
- API/worker behavior remains unchanged.

## Product Audit Separation

Local trace MUST NOT replace:

- `provider_traces`
- `persona_answers`
- `answer_traces`
- `/api/workspaces/{workspaceId}/audit`
- `/api/workspaces/{workspaceId}/provider-traces`

Product audit persistence failures and local trace filesystem failures are
separate diagnostics.
