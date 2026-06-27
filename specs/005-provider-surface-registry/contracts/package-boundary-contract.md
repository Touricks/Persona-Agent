# Contract: Package Boundary

## Dependency Direction

Allowed imports after implementation:

```text
packages/ai -> packages/provider-surface
packages/ai -> packages/contracts
apps/api -> packages/ai
apps/worker -> packages/ai
```

Forbidden imports:

```text
packages/provider-surface -> packages/ai
packages/provider-surface -> packages/contracts
packages/provider-surface -> packages/db
packages/provider-surface -> packages/ui
packages/provider-surface -> apps/*
packages/contracts -> packages/provider-surface
```

## Package Responsibilities

| Package | Owns | Must not own |
| --- | --- | --- |
| `packages/provider-surface` | provider prompt templates, provider-facing JSON schema objects, provider surface registry metadata | provider HTTP client, env reads, DB access, route handlers, UI components, runtime Zod parsers |
| `packages/contracts` | Zod DTO schemas, API envelopes, queue payload schemas, statuses, ids | provider request builders, prompt copy, provider HTTP calls |
| `packages/ai` | Responses API client, request builders, provider output parse helpers, provider trace helpers | hidden provider prompt/schema source of truth once registry exists |
| `apps/api` | HTTP route composition and API serialization | provider prompt/schema registry |
| `apps/worker` | BullMQ provider orchestration and persistence handoff | provider prompt/schema registry |

## README Requirements

Implementation must add or update:

- `packages/provider-surface/README.md`
- `packages/ai/README.md`
- `packages/contracts/README.md` when persona answer provider output parsing is moved into contracts
- `tests/README.md` if new provider registry tests are added

## Validation Rules

- TypeScript project references must include `packages/provider-surface`.
- `packages/ai` package dependencies must include `@persona-agent/provider-surface`.
- Tests must fail if `packages/provider-surface` imports forbidden packages.
- `pnpm typecheck` must prove the package graph compiles.
