# packages/ai

Status: v8 Phase 0 shell
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-27

## Purpose

Provider integration helpers for external LLM calls and structured provider
output parsing. Current behavior supports OpenAI-compatible chat completion
requests and Zod validation of JSON provider output.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map, typecheck script, and Zod dependency. | `zod` | Workspace package resolution |
| `src/index.ts` | Public export barrel for provider and structured-output helpers. | Local provider modules | `apps/api/src/provider.ts` |
| `src/provider/provider.ts` | Defines provider request/trace types, creates provider traces, and calls OpenAI-compatible chat completion endpoints. | Fetch API | `src/index.ts`, `apps/api/src/provider.ts` |
| `src/provider/structured-output.ts` | Parses raw provider JSON text with a supplied Zod schema and returns typed success/error results. | `zod`, provider trace types | Future extraction/critic code |
| `tsconfig.json` | TypeScript project configuration for the AI package. | Root TS config | Root `tsc -b` |

## Update Rule

When provider request formats, validation helpers, package dependencies, or
consumers change, update this README in the same change.
