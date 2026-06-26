# packages/ui

Status: v8 Phase 0 shell
Owner: Frontend/Product
Last Updated: 2026-06-27

## Purpose

Shared UI helper package placeholder for future reusable MUI-compatible
components. Current behavior is limited to string class-name and status-label
helpers.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map and typecheck script. | None beyond root install | Workspace package resolution |
| `src/index.ts` | Exposes `cx()` for conditional class names, `statusText()` for underscore-to-space labels, and Phase 0 status. | None | Future web components; `apps/web/next.config.ts` transpiles this package |
| `tsconfig.json` | TypeScript project configuration for UI package. | Root TS config | Root `tsc -b` |

## Update Rule

When shared UI helpers, MUI components, dependencies, or consumers change,
update this README in the same change.
