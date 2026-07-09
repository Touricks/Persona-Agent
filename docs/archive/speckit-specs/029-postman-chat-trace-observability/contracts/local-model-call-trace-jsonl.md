# Contract: Local Model Call Trace JSONL

## Location

```text
${PERSONA_LOCAL_WORKSPACE_DIR}/.persona/traces/model-calls.jsonl
```

The file is written only when local trace is explicitly enabled.

## JSONL Record

Each line is one JSON object:

```json
{
  "timestamp": "2026-07-01T00:00:00.000Z",
  "traceVersion": "local-model-call-trace.v1",
  "provider": "responses",
  "surfaceId": "profile.extract.signal.v1",
  "promptTemplateId": "prompt.profile.extract.signal.v1",
  "jsonSchemaId": "schema.profile.extract.signal.output.v1",
  "modelRef": "doubao-seed-2-1-pro-260628",
  "request": {
    "model": "doubao-seed-2-1-pro-260628",
    "store": false,
    "stream": false,
    "instructions": "system and task prompt text",
    "input": []
  },
  "httpStatus": 200,
  "providerStatus": "completed",
  "responseId": "resp_123",
  "response": {
    "status": "completed",
    "outputText": "{\"signals\":[],\"warnings\":[]}"
  },
  "latencyMs": 1234,
  "outcome": "succeeded"
}
```

## Redaction

The record must not contain:

- `TEXT_API_KEY`
- `Authorization`
- bearer tokens
- `.env.local` contents

## Outcomes

| Outcome | Condition |
|---|---|
| `succeeded` | HTTP response succeeded, provider status completed, output text parsed by provider boundary |
| `failed` | HTTP/fetch/provider status failure |
| `rejected` | provider returned content but downstream parser rejected schema |

`rejected` may be written by the extraction service after provider return if parser rejection occurs.
