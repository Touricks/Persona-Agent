# Contract: Provider Surface Registry

## Purpose

The registry contract defines the public TypeScript API that
`@persona-agent/provider-surface` exposes for provider prompt/schema inspection and for
`@persona-agent/ai` request builders.

## Public Exports

`@persona-agent/provider-surface` must export:

- `providerPromptTemplates`
- `providerJsonSchemas`
- `providerSurfaceRegistry`
- `compileProviderPromptInstructions(prompt)`
- `getProviderSurfaceEntry(id)`
- `getWindowExtractionSurface(domain)`
- `getPersonaGroundedAnswerSurface()`
- `ProviderCallId`
- `ProviderPromptTemplate`
- `ProviderJsonSchemaDefinition`
- `ProviderSurfaceRegistryEntry`

## Required Registry Coverage

The registry must include:

| ProviderCallId | Runtime consumer | Runtime parser reference |
| --- | --- | --- |
| `window_extraction.core` | `packages/ai/src/v8/window-extraction.ts` | `@persona-agent/contracts/coreWindowOutputSchema` |
| `window_extraction.dialogue` | `packages/ai/src/v8/window-extraction.ts` | `@persona-agent/contracts/dialogueWindowOutputSchema` |
| `window_extraction.decision` | `packages/ai/src/v8/window-extraction.ts` | `@persona-agent/contracts/decisionWindowOutputSchema` |
| `window_extraction.relationship` | `packages/ai/src/v8/window-extraction.ts` | `@persona-agent/contracts/relationshipWindowOutputSchema` |
| `window_extraction.topic` | `packages/ai/src/v8/window-extraction.ts` | `@persona-agent/contracts/topicWindowOutputSchema` |
| `persona_grounded_answer` | `packages/ai/src/v8/persona-answer.ts` | `@persona-agent/contracts/personaAnswerProviderOutputSchema` |

## Entry Shape

Each registry entry must provide:

```ts
type ProviderSurfaceRegistryEntry = {
  id: ProviderCallId;
  domain: "core" | "dialogue" | "decision" | "relationship" | "topic" | "answer";
  promptTemplateId: string;
  jsonSchemaId: string;
  schemaName: string;
  schemaVersion: string;
  policyVersion: string;
  consumer: string;
  runtimeParserRef: string;
  status: "active" | "deprecated";
};
```

## Provider JSON Schema Rules

- Root schemas must set `additionalProperties: false`.
- CandidateObservation schemas must set `additionalProperties: false`.
- Evidence pointer schemas must require `messageId` and `quote`.
- Persona answer schema must require `answer` and `boundaryNotes`.
- Registry schemas must not include secrets, model ids, endpoint ids, request
  ids, or runtime data.

## Provider Prompt Artifact Rules

Each provider prompt template must provide:

```ts
type ProviderPromptTemplate = {
  id: string;
  maintainer: {
    purpose: string;
    driftRisks: string[];
  };
  modelFacingPrompt: {
    roleAndHighLevelTask: string;
    dynamicOrRetrievedContent: string;
    detailedTaskInstructions: string[];
    examples: Array<{ label: string; input: string; output: string }>;
    repeatCriticalInstructions: {
      jsonSchema: Record<string, unknown>;
      fieldSemantics: string[];
      criticalRules: string[];
    };
  };
};
```

- `maintainer` is for human maintainers and must not be sent to the provider.
- `modelFacingPrompt` must preserve all five prompt-structure sections.
- `examples` must include at least one synthetic input/output pair.
- `repeatCriticalInstructions.jsonSchema` must match the corresponding
  provider JSON schema object or an explicit excerpt of it.
- `compileProviderPromptInstructions(prompt)` must compile only
  `modelFacingPrompt`.

## Runtime Consumption Rules

- `packages/ai` request builders must read compiled prompt instructions and
  provider JSON schema objects from `@persona-agent/provider-surface`.
- `packages/ai` may still assemble runtime `inputText` because it owns provider
  request building.
- Runtime output parsing must continue to use Zod schemas from
  `@persona-agent/contracts`.

## Non-Goals

- No OpenAPI generation in this slice.
- No function/tool-calling schema registry.
- No DB schema or persistence repository change.
- No UI route or MUI component change.
