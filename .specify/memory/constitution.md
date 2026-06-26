# Persona Agent Constitution

## Core Principles

### I. Evidence-First Persona Memory

Persona behavior MUST be grounded in canonical conversation evidence. Formal
persona objects must be derived through local observation, validation, indexing,
aggregation, and immutable snapshot commits. Unsupported claims MUST use bounded
or no-answer behavior.

### II. Person Identity And Analysis Lens Separation

Normalization MUST preserve original speaker labels, message order, source text,
source context, and available time information without assigning analysis roles.
The system MUST separate stable `PersonEntity` identity from per-run
`AnalysisLens` roles.

### III. Product-Level Specs And Contract-First Delivery

Product changes MUST start from `PRD.md` and the active Spec Kit package. Shared
API, job, UI, and persistence shapes MUST be represented in `packages/contracts`
before route, worker, DB, or UI code depends on them.

### IV. Material UI Form Interaction Standard

All new or materially changed frontend form surfaces MUST use Material UI
components for controls, menus, loading, empty, disabled, and error states.
Transfer, reorder, or compare interactions MUST provide accessible MUI-compatible
interaction patterns.

### V. Testable Evidence Quality Gates

Each delivered slice MUST include relevant contract, unit, integration, browser,
or eval checks. Evidence flows MUST test unsupported evidence, ambiguous
speakers, unconfirmed bindings, invalid provider output, incorrect quote
references, and snapshot reproducibility when those states are in scope.

## Product Constraints

- This `person-agent/` directory is an independent TypeScript implementation.
- Parent-directory Python, GraphRAG, Neo4j, Qdrant, and legacy modules are not
  implementation authority unless explicitly requested.
- P0 remains text-first and does not add vector DB, graph DB, simulation engine,
  reward training, or separate environment-model services.
- P1/P2 and experimental concepts must live behind explicit specs or paths.

## Development Workflow

- Work follows Spec Kit: specify, plan, tasks, implementation, validation, then
  analysis or issue creation as needed.
- Plans must include a Constitution Check.
- Exceptions must be documented with mitigation.
- Before implementation completion, relevant validation commands must pass or the
  failure must be reported.

## Governance

This constitution supersedes conflicting generated plans and local conventions.
Amendments require updating this file and affected templates or runtime guidance
in the same change.

**Version**: 2.0.0 | **Ratified**: 2026-06-26 | **Last Amended**: 2026-06-26
