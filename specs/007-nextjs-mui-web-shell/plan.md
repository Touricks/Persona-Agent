# Implementation Plan: Next.js/MUI Web Shell

**Branch**: `007-nextjs-mui-web-shell` | **Date**: 2026-06-30 | **Spec**: `specs/007-nextjs-mui-web-shell/spec.md`

**Input**: Feature specification from `specs/007-nextjs-mui-web-shell/spec.md`

## Summary

Implement `apps/web` as the first Next.js App Router + React + MUI shell. Add app routes for workspace, roles, profile, and chat; MUI theme/layout primitives; read-only shell selectors; package scripts/dependencies; README updates; validation scans; task summary; and commit.

## Technical Context

**Language/Version**: TypeScript, root Node engine `>=22.0.0 <26`

**Primary Dependencies**: Next.js, React, MUI, Emotion, MUI icons

**Storage**: None in this slice; routes render static shell read models only

**Testing**: `next build`, root TypeScript, Vitest regression suite, ESLint, source scans

**Target Platform**: Browser and Next.js server build consumed by future product UI and BFF-lite slices

**Project Type**: pnpm workspace app

**Performance Goals**: Shell routes should statically compile and avoid runtime backend calls

**Constraints**: Next.js owns UI/BFF-lite only; no long-running workflows; no `/test`; no manual DTO construction; no custom free text inputs in this slice

**Scale/Scope**: Initial product shell, navigation, and read-only route surfaces only

## Constitution Check

- Source of truth: Task 7 uses `docs/persona_memory_v10/architecture/00-system-overview.md`, relevant PRD v10 web/module sections, and quality gates from `09-testing-quality-gates.md` and `11-technical-stack-and-preflight.md`.
- MUI documentation gate: MUI MCP discovery was attempted twice; `mui_mcp` tools were not exposed in the current Codex tool session. Use conservative MUI primitives and record this gap.
- Provider gate: Not applicable because no provider-backed behavior is executed. `.env.local` provider key presence is inspected without printing values.
- Auth gate: `AUTH_SECRET` is missing locally; authenticated web routes are not implemented in this foundation slice.
- Module README discipline: `apps/web/README.md` must be updated with changed files, logic, dependencies, and consumers.
- Source comments: every TypeScript/TSX source file added under `apps/web` must start with a comment; every function must have a leading comment.
- No mock final-chain gate: web shell state must be read-only shell metadata and selectors, not fake final-chain responses or in-browser DTO builders.

## Project Structure

### Documentation (this feature)

```text
specs/007-nextjs-mui-web-shell/
├── spec.md
├── plan.md
├── data-model.md
└── tasks.md
```

### Source Code

```text
apps/web/
├── README.md
├── next-env.d.ts
├── next.config.mjs
├── package.json
├── app/
│   ├── chat/page.tsx
│   ├── globals.css
│   ├── layout.tsx
│   ├── page.tsx
│   ├── profile/page.tsx
│   └── roles/page.tsx
└── src/
    ├── index.ts
    └── shell/
        ├── AppShell.tsx
        ├── read-model.ts
        └── theme.ts
```

**Structure Decision**: Keep App Router page entrypoints under `apps/web/app` and reusable shell/view-model code under `apps/web/src/shell`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| N/A | N/A | N/A |
