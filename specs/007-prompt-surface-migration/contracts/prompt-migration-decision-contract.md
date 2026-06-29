# Contract: Prompt Migration Decision Record

## Purpose

Define the required content for deciding how each provider-facing prompt surface
participates in LangChain/LangSmith-style prompt migration.

## Record Shape

```json
{
  "promptSurfaceId": "window_extraction.core",
  "decision": "mirror_for_experimentation",
  "decisionDate": "2026-06-28",
  "decisionOwner": "AI/Evidence/Evaluation",
  "currentPromptTemplateId": "window_extraction_core_v1",
  "currentJsonSchemaId": "core_window_output_v1",
  "schemaVersion": "core_window_output_v1",
  "policyVersion": "provider_policy_v1",
  "runtimeParserRef": "coreWindowOutputSchema",
  "consumer": "packages/ai/src/v8/window-extraction.ts",
  "rationale": "Improve candidate prompt comparison without changing production runtime source of truth.",
  "expectedBenefit": "Faster prompt iteration and review.",
  "riskSummary": "External mutable references cannot be production authority.",
  "requiredGates": [
    "schema_compliance",
    "forbidden_field_rejection",
    "quote_precision",
    "window_membership",
    "numeric_guard",
    "replayability"
  ],
  "externalWorkspaceAllowed": true,
  "productionRuntimeAllowed": false,
  "dataHandling": "synthetic_or_redacted_only",
  "revisitCriteria": "Candidate passes all gates and has a promotion record."
}
```

## Required Values

`decision` must be one of:

- `stay_repo_owned`
- `mirror_for_experimentation`
- `promote_candidate`
- `reject`

`dataHandling` must be one of:

- `synthetic_only`
- `synthetic_or_redacted_only`
- `local_only`
- `prohibited_external`

## Validation Rules

- One active decision record is required for every active prompt surface.
- `productionRuntimeAllowed` cannot be true when the decision depends only on a
  mutable external alias.
- `promote_candidate` requires all blocking quality gates to be listed.
- `reject` requires `revisitCriteria`.
- Records must not include secrets or raw conversation text.
