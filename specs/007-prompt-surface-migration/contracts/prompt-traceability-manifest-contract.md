# Contract: Prompt Traceability Manifest

## Purpose

Define how production provider traces and replay documentation identify the exact
prompt artifact used for each provider-backed run.

## Manifest Shape

```json
{
  "providerSurfaceId": "window_extraction.core",
  "promptTemplateId": "window_extraction_core_v2",
  "jsonSchemaId": "core_window_output_v1",
  "schemaVersion": "core_window_output_v1",
  "policyVersion": "provider_policy_v1",
  "runtimeParserRef": "coreWindowOutputSchema",
  "promotionId": "promotion_window_extraction_core_20260628_001",
  "externalImmutableReference": "optional_external_commit_or_version",
  "localArtifactReference": "packages/provider-surface/src/prompts/window-extraction-core.ts",
  "traceFields": [
    "providerSurfaceId",
    "promptTemplateId",
    "jsonSchemaId",
    "schemaName",
    "schemaVersion",
    "policyVersion",
    "promotionId"
  ],
  "replayInstructions": [
    "Resolve local artifact from repository revision.",
    "Use recorded JSON schema and policy version.",
    "Do not resolve mutable external tags during replay."
  ]
}
```

## Validation Rules

- Every promoted prompt surface must have a manifest.
- Manifest trace fields must be sufficient to connect provider traces to local
  prompt artifacts and promotion records.
- Replay instructions must not require access to mutable external aliases.
- Manifest content must not include secrets, API keys, or raw user conversation
  text.
