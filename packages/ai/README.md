# packages/ai

Status: v8 Phase 0 provider integration shell
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-28

## Purpose

Provider integration helpers for external LLM calls and structured provider
output parsing. Current behavior supports OpenAI-compatible chat completion
requests, Responses API JSON-schema requests with timeout/error
classification, provider trace redaction, window extraction request building
from the shared provider surface registry, safe provider output
parsing/rejection through contracts, Persona-grounded answer request building
from the shared provider surface registry, and Zod validation of JSON provider
output through package boundaries. Provider trace builders can also carry
optional prompt promotion metadata while preserving recursive redaction.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map, typecheck script, contracts dependency, provider surface registry dependency, and Zod dependency. | `@persona-agent/contracts`, `@persona-agent/provider-surface`, `zod` | Workspace package resolution |
| `src/index.ts` | Public export barrel for legacy provider helpers, Responses API v8 provider helpers, provider trace helpers, window extraction helpers, and Persona-grounded answer helpers. | Local provider modules | `apps/api/src/provider.ts`, `apps/api/src/routes/persona-answers.ts`, `apps/worker` |
| `src/provider/provider.ts` | Defines provider request/trace types, creates provider traces, and calls OpenAI-compatible chat completion endpoints. | Fetch API | `src/index.ts`, `apps/api/src/provider.ts` |
| `src/provider/structured-output.ts` | Parses raw provider JSON text with a supplied Zod schema and returns typed success/error results. | `zod`, provider trace types | Future extraction/critic code |
| `src/v8/provider.ts` | Implements Responses API `/responses` JSON-schema client, request body construction, response text extraction from output content, token cost capture, timeout handling, HTTP failure classification, and redacted provider error metadata. | Fetch API | Worker extraction orchestration, provider tests |
| `src/v8/provider-trace.ts` | Builds redacted provider trace records by removing sensitive request fields before storage/audit and stamping runtime, parse, raw-output audit, retry, latency, policy, response-id, and optional prompt promotion metadata. | None | API provider trace route, worker extraction orchestration, provider trace tests, prompt promotion traceability tests |
| `src/v8/persona-answer.ts` | Builds Persona-grounded answer JSON-schema requests from `@persona-agent/provider-surface`, calls the configured Responses provider, parses answer output with contracts, and records redacted answer provider traces. | `@persona-agent/contracts`, `@persona-agent/provider-surface`, Responses provider helpers | `apps/api/src/routes/persona-answers.ts`, answer provider tests |
| `src/v8/window-extraction.ts` | Builds domain-specific window extraction prompt requests from `@persona-agent/provider-surface` containing evidence window, analysis lens, schema version, policy version, and correlation id; parses provider output with fixed v8 schemas and rejects malformed JSON, schema drift, forbidden fields, and message ids outside the source window. | `@persona-agent/contracts`, `@persona-agent/provider-surface` | Worker extraction orchestration, provider tests |
| `tsconfig.json` | TypeScript project configuration for the AI package with contracts and provider-surface project references. | Root TS config, `packages/contracts`, `packages/provider-surface` | Root `tsc -b` |

## Update Rule

When provider request formats, validation helpers, package dependencies, or
consumers change, update this README in the same change.
