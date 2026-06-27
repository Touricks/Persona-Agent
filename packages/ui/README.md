# packages/ui

Status: v8 Phase 0 shell
Owner: Frontend/Product
Last Updated: 2026-06-27

## Purpose

Shared UI package for reusable MUI-compatible Persona Agent components. Current
behavior includes import quality display, binding/lens summary display, and
evidence audit display components, persona read-model display components,
Persona Answer trace display components, plus small string helper utilities.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map, UI dependencies, and typecheck script. | `@mui/material`, `@persona-agent/contracts`, `react` | Workspace package resolution, web app |
| `src/index.ts` | Exposes shared v8 components, `cx()` for conditional class names, `statusText()` for underscore-to-space labels, and Phase 0 status. | `src/v8/evidence-audit.tsx`, `src/v8/import-binding.tsx`, `src/v8/persona-answer.tsx`, `src/v8/persona-profile.tsx` | `apps/web`, future UI surfaces |
| `src/v8/evidence-audit.tsx` | Provides MUI EvidenceAuditPanel with status chips, rejection/error states, EvidenceWindow table, ObservationRecord summary, EvidenceRef table, and raw output panel. | React, MUI, `@persona-agent/contracts` | `apps/web/app/test/evidence/page.tsx`, Playwright evidence audit test |
| `src/v8/import-binding.tsx` | Provides MUI ImportQualityPanel and BindingLensSummary components with loading, empty, failed, discarded, ready, metric, table, and chip states. | React, MUI, `@persona-agent/contracts` | `apps/web/app/import/page.tsx`, `apps/web/app/bindings/page.tsx`, Playwright tests |
| `src/v8/persona-answer.tsx` | Provides MUI PersonaAnswerPanel with answer mode chips, commit/trace ids, evidence-gap metrics, and boundary note alerts. | React, MUI, `@persona-agent/contracts` | `apps/web/app/persona/[personId]/answer/page.tsx`, Playwright answer test |
| `src/v8/persona-profile.tsx` | Provides MUI PersonaProfilePanel for PersonaDocument identity facts, evidence ref chips, commit metadata, status states, and version history table. | React, MUI, `@persona-agent/contracts` | `apps/web/app/persona/[personId]/page.tsx`, Playwright persona tests |
| `tsconfig.json` | TypeScript project configuration for UI package. | Root TS config | Root `tsc -b` |

## Update Rule

When shared UI helpers, MUI components, dependencies, or consumers change,
update this README in the same change.
