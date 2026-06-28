# apps/web

Status: v8 Phase 0 shell
Owner: Frontend/Product
Last Updated: 2026-06-27

## Purpose

Next.js application shell for Persona Agent. The current UI includes the v8
Phase 0 status page, source import quality workflow, and binding/analysis-lens
workflow built with Material UI, plus the `/test/evidence` audit workflow for
window/provider/validation inspection without required request JSON editing,
persona profile commit/document/restore workflow with generated commit payloads,
evidence drawer trace view, correction message panel, Persona Answer
workflow, `/test` audit metadata plus provider trace audit view, and a shared
browser-local product workspace selector.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines web package scripts and direct frontend/workspace dependencies, including Next.js, React, React DOM, and the `dev:local` port-3100 entry. | Next.js, React, React DOM, MUI, Emotion, `@persona-agent/contracts`, `@persona-agent/ui` | Root `pnpm dev`, root `pnpm dev:local`, web build/typecheck |
| `app/bindings/page.tsx` | Client-side MUI workflow for creating people, confirming speaker bindings, creating analysis lenses, and saving correction canonical messages through the API. | React, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright binding/lens test |
| `app/import/page.tsx` | Client-side MUI import workflow for uploading/pasting Feishu or JSONL text, calling the source import API, and displaying ImportQualityReport results and suggested bindings. | React, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright import quality test |
| `app/layout.tsx` | Root HTML layout and app provider wrapper. | React, `app/providers.tsx`, `app/styles.css` | Next.js app router |
| `app/page.tsx` | v8 Phase 0 landing/status page with implementation status, contract-surface display, and shared workspace selector. | MUI components, `app/workspace-selector.tsx` | Browser users, visual checks, workspace E2E test |
| `app/persona/[personId]/corrections.tsx` | Client-side MUI correction form that creates canonical correction messages through the identity API. | React, MUI, `@persona-agent/contracts` | `app/persona/[personId]/page.tsx` |
| `app/persona/[personId]/evidence-drawer.tsx` | MUI drawer that traces loaded persona evidence refs through ObservationRecord, EvidenceRef, EvidenceWindow, source span, and quote data assembled by the persona page or future API read path. | React, MUI, `@persona-agent/contracts` | `app/persona/[personId]/page.tsx`, Playwright persona evidence test |
| `app/persona/[personId]/answer/page.tsx` | Client-side MUI Persona Answer workflow that selects explicit personaCommitId or active head, submits a question to the repository-backed answer API, and displays answer mode, evidence gaps, and trace data. | React, Next navigation, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright persona answer test |
| `app/persona/[personId]/page.tsx` | Client-side MUI persona profile workflow that uses business fields to assemble commit build requests and evidence trace previews, builds persisted commits, reads persisted commit-pinned PersonaDocuments, restores prior commits by targetCommitId, and displays correction controls through API responses. | React, Next navigation, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright persona profile/version tests |
| `app/persona/[personId]/versions.tsx` | MUI version control panel for restoring the first loaded commit and surfacing restore status. | React, MUI, `@persona-agent/contracts` | `app/persona/[personId]/page.tsx` |
| `app/providers.tsx` | Client-side MUI theme, CSS baseline, and workspace context provider. | React, MUI, `src/theme.ts`, `app/workspace-context.tsx` | `app/layout.tsx` |
| `app/styles.css` | Global box sizing, body margin, text, and background styles. | CSS runtime | Next.js app router |
| `app/test/page.tsx` | Client-side MUI audit metadata view that loads workspace route, contract-surface, guardrail, and redacted provider trace summary data from real audit/provider-trace APIs. | React, MUI, `@persona-agent/contracts` | Browser users, Playwright audit test |
| `app/test/evidence/page.tsx` | Client-side MUI audit workflow that uses business fields to assemble canonical timeline, speaker binding, provider output, and candidate payloads before building EvidenceWindows, parsing provider output, validating observations, and viewing EvidenceRefs through real API routes. | React, MUI, `@persona-agent/contracts`, `@persona-agent/ui` | Browser users, Playwright evidence audit test |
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
