# Persona Agent

Persona Agent is being restarted from `PRD.md`.

The new product direction is a Judgment Transfer Console: upload real conversations,
bind speakers, review evidence-backed attitude cards, then apply those reviewed
judgment patterns to a new user problem with clear evidence boundaries.

## Local Setup

```bash
pnpm install
pnpm dev
```

API health runs at `http://localhost:8787/health`. The web app uses
`http://127.0.0.1:3000`.

## Current Entry

Open `http://127.0.0.1:3000` to see the restart landing page and MVP workflow shape.
The old implementation-specific routes, contracts, specs, and docs/core package have
been removed.

## UI Governance

New or materially changed frontend form surfaces must use Material UI (MUI)
components for form controls, menus, click/loading/error states, and drag-and-drop
interactions when users transfer, reorder, or compare form items.

## Validation Gates

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

## Product Boundaries

Imported transcripts remain evidence, not proof of live intent. MBTI/OCEAN inputs
are subjective learning-direction hints, not verified facts or diagnoses. Evidence
and reviewed attitude cards outrank style prompts and user-provided personality labels.
