# apps/web

Status: v8 Phase 0 shell
Owner: Frontend/Product
Last Updated: 2026-06-27

## Purpose

Next.js application shell for Persona Agent. The current UI is a static v8 Phase
0 status page built with Material UI and summarizes runtime status plus contract
boundaries. It does not yet implement import, binding, evidence audit, persona
profile, or answer workflows.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines web package scripts and frontend dependencies. | Next.js, React, MUI, Emotion | Root `pnpm dev`, web build/typecheck |
| `app/layout.tsx` | Root HTML layout and app provider wrapper. | React, `app/providers.tsx`, `app/styles.css` | Next.js app router |
| `app/page.tsx` | v8 Phase 0 landing/status page with implementation status and contract-surface display. | MUI components | Browser users, visual checks |
| `app/providers.tsx` | Client-side MUI theme and CSS baseline provider. | React, MUI, `src/theme.ts` | `app/layout.tsx` |
| `app/styles.css` | Global box sizing, body margin, text, and background styles. | CSS runtime | Next.js app router |
| `next-env.d.ts` | Next.js generated TypeScript ambient declarations. | Next.js | TypeScript compiler |
| `next.config.ts` | Next.js config, strict mode, workspace package transpilation, `.js` aliasing. | Next.js | Web build/dev server |
| `src/theme.ts` | Shared MUI theme palette, typography, shape, and button defaults. | MUI theme API | `app/providers.tsx` |
| `tsconfig.json` | TypeScript project configuration for the web app. | Root TS config, Next types | Root `tsc -b`, web typecheck |

## Update Rule

When web source files, UI behavior, MUI dependencies, package consumers, or app
routes change, update this README in the same change.
