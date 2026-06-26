# AI Package Contracts

## Package Boundary

Package name: `@persona-agent/ai`

Allowed consumers:

- `apps/worker`
- `apps/web`
- `tests/*`
- `packages/persona-core` only when consuming provider-neutral request builders

Allowed dependencies:

- `@persona-agent/contracts`

Disallowed dependencies:

- `apps/*`
- `@persona-agent/db`
- UI components

## Exports

```ts
export * from "./provider/provider";
export * from "./provider/structured-output";
export * from "./prompts/attitude-card-extraction";
export * from "./prompts/transfer-answer";
export * from "./prompts/correction-guidance";
export * from "./prompts/memory-patch";
export * from "./demo/workspace-demo";
export * from "./demo/card-demo";
export * from "./demo/correction-demo";
export * from "./demo/memory-demo";
export * from "./demo/evidence-gap-demo";
export * from "./eval/transfer-questions";
```

## Prompt Template Shape

```ts
interface AiPromptTemplate {
  id: string;
  purpose: string;
  responseName: string;
  temperature: number;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  metadata: Record<string, string>;
}
```

Rules:

- Prompt templates can instruct output format but cannot be the only enforcement
  for evidence-first behavior.
- Output must still be validated through `packages/contracts` or a documented
  schema.
- Template IDs must be stable for tests and provider traces.

## Request Builder Shape

```ts
interface AiRequestBuilder<TInput> {
  templateId: string;
  build(input: TInput): {
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
    responseName: string;
    temperature: number;
    metadata: Record<string, string>;
  };
}
```

Rules:

- Builders must accept typed product records.
- Builders must not create source evidence or accepted facts.
- Builders must preserve source IDs in metadata or message content so provider
  traces are auditable.
