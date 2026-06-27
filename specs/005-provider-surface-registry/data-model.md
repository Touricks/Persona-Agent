# Data Model: Provider Surface Registry

This feature does not add durable database entities. The model below describes
static TypeScript registry artifacts that should live in `packages/provider-surface`.

## ProviderCallId

Stable identifier for one provider-backed runtime call.

Fields:

- `id`: string literal. Required.

Allowed current values:

- `window_extraction.core`
- `window_extraction.dialogue`
- `window_extraction.decision`
- `window_extraction.relationship`
- `window_extraction.topic`
- `persona_grounded_answer`

Validation rules:

- Must be stable across refactors.
- Must not encode environment values, provider endpoint ids, API keys, or
  request ids.
- Adding a provider-backed call requires adding a new id and tests.

## ProviderPromptTemplate

Static provider prompt artifact.

Fields:

- `id`: stable prompt id.
- `maintainer.purpose`: maintainer-only reason this prompt exists and what
  boundary it owns.
- `maintainer.driftRisks`: maintainer-only checks most likely to drift across
  PRD, provider schema, runtime parser, examples, and request builders.
- `modelFacingPrompt.roleAndHighLevelTask`: 1-2 sentence provider-facing role
  and task description.
- `modelFacingPrompt.dynamicOrRetrievedContent`: provider-facing explanation of
  the runtime data the model receives and how to use it.
- `modelFacingPrompt.detailedTaskInstructions`: concrete extraction or answer
  rules.
- `modelFacingPrompt.examples`: at least one synthetic input/output pair.
- `modelFacingPrompt.repeatCriticalInstructions.jsonSchema`: provider-facing
  schema or schema excerpt describing the JSON the model must return.
- `modelFacingPrompt.repeatCriticalInstructions.fieldSemantics`:
  field-by-field meaning of the expected JSON.
- `modelFacingPrompt.repeatCriticalInstructions.criticalRules`: repeated
  high-risk rules and forbidden output boundaries.

Validation rules:

- Must not read `.env` or runtime state.
- Must not contain secrets.
- Maintainer metadata must not be compiled into provider instructions.
- Examples are prompt examples only and must not become runtime fallback data.
- Must not ask provider to output PRD-forbidden fields such as confidence,
  stability, generated ids, free dimensions, or subject person ids.

## ProviderJsonSchemaDefinition

Provider-facing JSON schema object for Responses API structured output.

Fields:

- `id`: stable schema definition id.
- `schemaName`: Responses API `text.format.name`.
- `schemaVersion`: schema version string.
- `jsonSchema`: JSON-serializable schema object.
- `runtimeParserRef`: string reference to the authoritative parser in
  `packages/contracts`.

Validation rules:

- Root object must use `additionalProperties: false`.
- Nested provider-owned objects must use `additionalProperties: false`.
- CandidateObservation objects must allow only `claim`, `evidence`,
  `counterEvidence`, and `scopeHints`.
- Runtime parsing must still use `packages/contracts` Zod schemas.

## ProviderSurfaceRegistryEntry

Inspectable mapping for one provider call.

Fields:

- `id`: ProviderCallId.
- `domain`: `core`, `dialogue`, `decision`, `relationship`, `topic`, or
  `answer`.
- `promptTemplateId`: id of ProviderPromptTemplate.
- `jsonSchemaId`: id of ProviderJsonSchemaDefinition.
- `schemaName`: provider schema name.
- `schemaVersion`: schema version string.
- `policyVersion`: default policy version string.
- `consumer`: package/file-level consumer reference.
- `runtimeParserRef`: parser/schema reference in `packages/contracts`.

Relationships:

- One ProviderSurfaceRegistryEntry references one ProviderPromptTemplate.
- One ProviderSurfaceRegistryEntry references one ProviderJsonSchemaDefinition.
- Window extraction registry entries use domain-specific prompt templates and
  domain-specific schema definitions.

State values:

- `active`: runtime request builder consumes the registry entry.
- `deprecated`: retained for compatibility but not used by current runtime.

For this slice, all six current entries should be `active` after
implementation. Planned but unconsumed provider surfaces should not be exported
from the registry until a later spec makes them runtime behavior.
