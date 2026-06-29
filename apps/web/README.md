# apps/web

Status: v8 Phase 0 shell and data-backed formal workbench
Owner: Frontend/Product
Last Updated: 2026-06-27

## Purpose

Next.js application shell for Persona Agent. The current UI includes the v8
Phase 0 status page, source import quality workflow, and binding/analysis-lens
workflow built with Material UI, plus the `/test/evidence` audit workflow for
window/provider/validation inspection without required request JSON editing.
Formal persona profile and answer pages now consume data-backed workbench
readiness, version options, PersonaDocument selectors, and read-only evidence
trace APIs instead of constructing formal memory DTOs in browser forms. `/test`
audit metadata plus provider trace audit view and a shared browser-local product
workspace selector remain available.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines web package scripts and direct frontend/workspace dependencies, including Next.js, React, React DOM, and the `dev:local` port-3100 entry. | Next.js, React, React DOM, MUI, Emotion, `@persona-agent/contracts`, `@persona-agent/ui` | Root `pnpm dev`, root `pnpm dev:local`, web build/typecheck |
| `app/bindings/page.tsx` | Client-side MUI workflow for creating people, confirming speaker bindings, creating analysis lenses, and saving correction canonical messages through the API. | React, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright binding/lens test |
| `app/import/page.tsx` | Client-side MUI import workflow for uploading/pasting Feishu or JSONL text, calling the source import API, and displaying ImportQualityReport results and suggested bindings. | React, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright import quality test |
| `app/layout.tsx` | Root HTML layout and app provider wrapper. | React, `app/providers.tsx`, `app/styles.css` | Next.js app router |
| `app/page.tsx` | v8 Phase 0 landing/status page with implementation status, contract-surface display, and shared workspace selector. | MUI components, `app/workspace-selector.tsx` | Browser users, visual checks, workspace E2E test |
| `app/persona/[personId]/corrections.tsx` | Client-side MUI correction form that creates canonical correction messages through the identity API. | React, MUI, `@persona-agent/contracts` | `app/persona/[personId]/page.tsx` |
| `app/persona/[personId]/evidence-drawer.tsx` | MUI drawer that traces loaded persona evidence refs through ObservationRecord, EvidenceRef, EvidenceWindow, source span, and quote data supplied by backend evidence-trace read APIs. | React, MUI, `@persona-agent/contracts` | `app/persona/[personId]/page.tsx`, Playwright persona evidence test |
| `app/persona/[personId]/answer/page.tsx` | Client-side MUI Persona Answer workflow that loads workbench readiness, selects backend-provided commit versions, keeps `Question` as the only formal free business text input, submits commit-pinned answer requests without user-selected answer mode, and displays answer mode/evidence gaps/trace data as results. | React, Next navigation, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright persona answer and workbench field-governance tests |
| `app/persona/[personId]/page.tsx` | Client-side MUI persona profile workflow that loads data-backed workbench readiness, shows module-backed blockers/source/version/evidence status, reads commit-pinned PersonaDocuments by selector, opens backend evidence traces, and exposes correction controls without browser-side formal commit/evidence DTO builders. | React, Next navigation, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright persona profile/version and workbench field-governance tests |
| `app/persona/[personId]/versions.tsx` | MUI version control panel for restoring the first loaded commit and surfacing restore status. | React, MUI, `@persona-agent/contracts` | `app/persona/[personId]/page.tsx` |
| `app/providers.tsx` | Client-side MUI theme, CSS baseline, and workspace context provider. | React, MUI, `src/theme.ts`, `app/workspace-context.tsx` | `app/layout.tsx` |
| `app/styles.css` | Global box sizing, body margin, text, and background styles. | CSS runtime | Next.js app router |
| `app/test/page.tsx` | Client-side MUI audit metadata view that loads workspace route, contract-surface, guardrail, and redacted provider trace summary data from real audit/provider-trace APIs. | React, MUI, `@persona-agent/contracts` | Browser users, Playwright audit test |
| `app/test/evidence/page.tsx` | Explicit Test Audit MUI workflow that keeps manual canonical timeline, speaker binding, provider output, and candidate payload construction scoped to `/test` before building EvidenceWindows, parsing provider output, validating observations, and viewing EvidenceRefs through real API routes. | React, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright evidence audit and test-boundary tests |
| `app/workspace-context.tsx` | Client-side shared workspace provider, hook, and MUI workspace field that sync valid `ws_...` product workspace ids to localStorage. | React, MUI, `@persona-agent/contracts`, `app/workspace-state.ts` | Home selector and workspace-aware pages |
| `app/workspace-selector.tsx` | Home page MUI selector for saving/resetting the shared product workspace and opening common local workflow routes. | React, MUI, `app/workspace-context.tsx` | `app/page.tsx`, Playwright home workspace test |
| `app/workspace-state.ts` | Default workspace id, localStorage key, and workspace id validation helper. | `@persona-agent/contracts` | Workspace context, unit tests |
| `next-env.d.ts` | Next.js generated TypeScript ambient declarations. | Next.js | TypeScript compiler |
| `next.config.ts` | Next.js config, strict mode, workspace package transpilation, `.js` aliasing. | Next.js | Web build/dev server |
| `src/theme.ts` | Shared MUI theme palette, typography, shape, and button defaults. | MUI theme API | `app/providers.tsx` |
| `tsconfig.json` | TypeScript project configuration for the web app. | Root TS config, Next types | Root `tsc -b`, web typecheck |

## Update Rule

When web source files, UI behavior, MUI dependencies, package consumers, or app
routes change, update this README in the same change.
