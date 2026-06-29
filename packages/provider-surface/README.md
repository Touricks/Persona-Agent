# packages/provider-surface

Status: v8 Phase 0 provider surface registry and prompt migration governance
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-28

## Purpose

Inspectable package for provider-facing prompt artifacts, Responses API JSON
schema definitions, prompt compilation, and provider surface registry metadata.
It also owns prompt migration governance validation helpers used to review
external prompt experiments, promotion records, and traceability manifests. This
package does not own provider clients, environment reads, runtime DTO
validation, API routes, queue payloads, database access, or UI components.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines the private `@persona-agent/provider-surface` workspace package export and typecheck script. | None beyond root install | Workspace package resolution, `packages/ai` |
| `tsconfig.json` | TypeScript project configuration for the provider-surface package. | Root TS config | Root `tsc -b` |
| `src/index.ts` | Public barrel for provider surface exports. | Local provider-surface modules | `packages/ai`, tests |
| `src/types.ts` | Provider call ids, prompt artifact, provider JSON schema, and registry entry types. | None | Provider surface modules, tests |
| `src/registry.ts` | Maps provider call ids to prompt ids, schema ids, schema/policy versions, runtime consumers, parser references, and active status. | Local schema metadata and types | `packages/ai`, provider registry tests |
| `src/migration-governance.ts` | Defines prompt migration decision, fixture, candidate, evaluation, promotion, and traceability manifest types plus validation helpers for immutable external references, local replay boundaries, fixture data classes, and active-surface coverage. | Local registry and types | Prompt migration governance tests, Spec Kit governance artifacts |
| `src/schemas/common.ts` | Shared JSON schema helpers for window extraction output schemas. | None | Domain schema modules |
| `src/schemas/*.ts` | Defines Responses API provider-facing JSON schemas for five window extraction domains and Persona-grounded answer output. | Local schema helpers and types | Provider registry, prompts, `packages/ai`, tests |
| `src/schemas/index.ts` | Aggregates schema definitions into `providerJsonSchemas` and exports policy version metadata. | Domain schema modules | Provider registry, prompts, tests |
| `src/prompts/window-extraction-shared.ts` | Builds common five-part window extraction prompt artifacts while keeping maintainer metadata out of provider instructions. | Local types | Domain prompt modules |
| `src/prompts/window-extraction-*.ts` | Defines domain-specific window extraction prompt artifacts with synthetic examples, schema semantics, and critical rules. | Local schema definitions, prompt helper | Provider prompt registry, `packages/ai`, tests |
| `src/prompts/persona-grounded-answer.ts` | Defines commit-pinned Persona-grounded answer prompt artifact with schema semantics and critical rules. | Persona answer schema definition | Provider prompt registry, `packages/ai`, tests |
| `src/prompts/compiler.ts` | Compiles only model-facing prompt content into provider instructions. | Local prompt types | `packages/ai`, tests |
| `src/prompts/index.ts` | Aggregates prompt artifacts into `providerPromptTemplates` and exports compiler/helpers. | Prompt modules | Provider registry, `packages/ai`, tests |

## Boundary Rules

- Provider-surface may not import `apps/*`, `packages/ai`, `packages/contracts`, `packages/db`, or `packages/ui`.
- Runtime parser references stay as strings; Zod parser authority remains in `packages/contracts`.
- Synthetic examples are prompt examples only and must never become runtime fallback or final UX data.
- Only compiled `modelFacingPrompt` content may be sent to provider requests.
- External prompt workspace references are governance metadata only; production
  eligibility requires local artifacts, immutable external references when
  present, quality evidence, and rollback metadata.

## Update Rule

When provider prompt artifacts, provider-facing JSON schemas, registry metadata,
package dependencies, or consumers change, update this README in the same
change.
