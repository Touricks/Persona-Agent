# packages/contracts

Status: v8 Phase 0 shell
Owner: Backend/Contracts/Data
Last Updated: 2026-06-27

## Purpose

Shared TypeScript and Zod contract surface for v8 Phase 0. This package owns
canonical DTO schemas, ID formats, status enums, error envelopes, and queue
names before apps or other packages depend on them.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map and typecheck script. | None beyond root install | Workspace package resolution |
| `src/index.ts` | Exports v8 Phase 0 DTO schemas and types for source documents, canonical messages, people, bindings, lenses, evidence windows, observations, evidence refs, indexes, snapshots, commits, heads, documents, answers, and numeric guard policy. | `zod`, shared IDs/statuses/errors | `apps/api`, `apps/worker`, tests, future web/core/db code |
| `src/shared/errors.ts` | Defines shared API error codes, recoverability values, and error response schemas. | `zod` | API error and validation middleware |
| `src/shared/ids.ts` | Defines branded ID prefixes, schemas, and UUID-based ID creation. | `zod`, Web Crypto | API logging, contracts, tests |
| `src/shared/statuses.ts` | Defines import, parse, merge, binding, lens, message, window, observation, lifecycle, commit, answer, and queue enums. | `zod` | Contracts, worker queue registration, tests |
| `tsconfig.json` | TypeScript project configuration for shared contracts. | Root TS config | Root `tsc -b` |

## Update Rule

When shared DTOs, status enums, queue names, error shapes, dependencies, or
consumers change, update this README in the same change.
