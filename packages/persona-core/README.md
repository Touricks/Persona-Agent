# packages/persona-core

Status: v8 Phase 0 shell
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-27

## Purpose

Domain-policy package placeholder for deterministic persona and evidence logic.
Current behavior is limited to generic domain error and result helpers; v8
normalization, validation, aggregation, and answer policies are not yet rebuilt.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map and typecheck script. | None beyond root install | Workspace package resolution |
| `src/domain-error.ts` | Defines `DomainError` with code and optional cause. | None | Future policy modules |
| `src/index.ts` | Public export barrel and Phase 0 status constant. | Local helpers | Future API/worker/core imports |
| `src/result.ts` | Defines `Result`, `ok`, and `err` helpers for explicit success/error returns. | None | Future policy modules |
| `tsconfig.json` | TypeScript project configuration for persona-core package. | Root TS config | Root `tsc -b` |

## Update Rule

When domain policies, helper types, dependencies, or consumers change, update
this README in the same change.
