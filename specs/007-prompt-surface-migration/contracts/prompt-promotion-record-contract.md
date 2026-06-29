# Contract: Prompt Promotion Record

## Purpose

Define the evidence required before a prompt candidate becomes production
eligible.

## Record Shape

```json
{
  "promotionId": "promotion_window_extraction_core_20260628_001",
  "promptSurfaceId": "window_extraction.core",
  "candidateId": "candidate_window_extraction_core_20260628_001",
  "approvedPromptTemplateId": "window_extraction_core_v2",
  "approvedJsonSchemaId": "core_window_output_v1",
  "schemaVersion": "core_window_output_v1",
  "policyVersion": "provider_policy_v1",
  "runtimeParserRef": "coreWindowOutputSchema",
  "externalImmutableReference": "optional_external_commit_or_version",
  "localArtifactReference": "packages/provider-surface/src/prompts/window-extraction-core.ts",
  "templateFormat": "local_provider_prompt_template",
  "qualityEvidenceRefs": [
    "eval_core_window_schema_20260628",
    "eval_core_window_quote_precision_20260628"
  ],
  "reviewer": "AI/Evidence/Evaluation",
  "approvedAt": "2026-06-28T00:00:00.000Z",
  "rollbackReference": {
    "promptTemplateId": "window_extraction_core_v1",
    "promotionId": "previous_or_initial_local_artifact"
  },
  "releaseNotes": "Promotes reviewed prompt artifact while preserving schema and policy bindings."
}
```

## Validation Rules

- `promotionId`, `promptSurfaceId`, `candidateId`, local artifact reference,
  schema binding, policy binding, parser binding, reviewer, and rollback
  reference are mandatory.
- If `externalImmutableReference` is present, it must identify an immutable
  prompt version, not a mutable tag or environment alias.
- `qualityEvidenceRefs` must cover all required gates for the prompt surface.
- The approved prompt must not request confidence, stability, time scope, free
  dimensions, generated ids, or formal evidence objects from the provider.
- Promotion records must be reviewable without calling an external prompt
  service.
