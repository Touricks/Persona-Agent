# Frontend V1

Status: Accepted
Owner: Frontend + Product
Last Updated: 2026-06-27
Applies To: `apps/web`, `packages/ui`
Depends On: `../product/product_scope_v1.md`, `../contracts/contract_mapping_v1.md`, `../../frontend/ui-governance.md`
Blocks: Web implementation and E2E testing
Decision State: Accepted

## 1. Executive Summary

Frontend V1 uses Next.js App Router, React 19, Material UI 9, Emotion, and
shared components in `packages/ui`. The UI is an evidence review and audit tool,
not a generic chat/report generator.

## 2. Current Reality

`apps/web` already contains Next.js App Router pages and MUI workflows for
import, binding/lens, evidence audit, persona profile, evidence drawer,
versions, corrections, answer, and `/test` metadata. The package now declares
Next/React runtime dependencies directly so the web package boundary is clear.

## 3. Target State

### 3.1 Framework Boundary

| Area | Decision |
| --- | --- |
| Framework | Next.js 15 App Router |
| UI runtime | React 19 and React DOM |
| Component system | Material UI 9 with Emotion |
| Shared UI package | `packages/ui` |
| Styling | MUI theme plus minimal global CSS |
| Data access | Browser calls Hono API routes; no DB/Redis/provider direct access |

### 3.2 User Journeys

- Import quality review.
- Person registry and speaker binding.
- Analysis lens selection.
- Evidence window and provider/validation audit.
- Persona profile with Evidence Drawer.
- Version history and restore.
- Correction input as canonical conversation.
- Commit-pinned Persona Answer.
- `/test` audit surfaces.

## 4. Contracts / Interfaces

| Interface | Frontend responsibility | Owner |
| --- | --- | --- |
| Behavior API mapping | Use accepted route behavior and envelope | Frontend/API |
| `packages/contracts` DTOs | Type request/response and viewmodel transforms | Frontend/Contracts |
| `packages/ui` | Reusable MUI panels for persona workflows | Frontend |
| MUI components | Forms, tabs, tables, dialogs, drawers, chips, alerts | Frontend |

## 5. Implementation Slices

| Slice | Frontend scope | Notes |
| --- | --- | --- |
| Import DB-backed UI | show persisted staged/quality state | Blocks DB import UX |
| Binding/lens UI | confirm binding and lens against API state | Blocks extraction |
| Evidence audit UI | read persisted windows/traces/validation | Blocks reviewer trust |
| Persona UI | read commit-pinned document and evidence drawer | Blocks profile completion |
| Answer UI | submit commit-pinned question and show trace | Blocks answer completion |

## 6. Acceptance Tests

- Pages render without sample personas as final state.
- Import UI displays persisted import quality.
- Evidence Drawer expands to persisted quote trace.
- Version history reads historical commit document.
- Answer UI requires or sends explicit personaCommitId.
- Mobile and desktop layouts avoid overlap and clipped text.

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Data fetching style | Frontend/API | Use route-local client fetch first; introduce shared API client when duplication is real |
| Auth/session UI | Product/Security | Local MVP can stay auth-light; external exposure requires auth design |

## 8. Related Docs

- `../../frontend/ui-governance.md`
- `../contracts/contract_mapping_v1.md`
- `../testing/e2e_plan_v1.md`
