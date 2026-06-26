# Persona Agent

Persona Agent is a TypeScript monorepo restart for the v8 evidence-grounded
persona memory product.

## Current Source

- Product source: `docs/prd/PRD_v8.md`
- Appendix: `docs/prd/Appendix_v8.md`
- Input/API references: `docs/reference/`
- Next planning package: `specs/001-evidence-grounded-persona-memory/`

## Local Setup

```bash
pnpm install
pnpm dev
```

API health runs at `http://localhost:8787/health`. The web app defaults to
`http://127.0.0.1:3000`, or `http://127.0.0.1:3100` when started through the
Playwright config.

## Validation Gates

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

## Product Boundaries

P0 is text-first and evidence-first. Canonical conversation evidence, person
identity, analysis lens, local observation, quote validation, evidence indexing,
aggregation, snapshot commits, and answer traces are the core implementation
surfaces. Vector DB, graph DB, simulation, reward training, and derived trait
views are outside P0 unless a later spec explicitly reopens them.
