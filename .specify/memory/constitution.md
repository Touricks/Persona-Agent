<!--
Sync Impact Report
Version change: 2.0.0 -> 3.0.0
Modified principles:
- Product-Level Specs And Contract-First Delivery -> Docs/PRD Source Authority And Reference Routing
- Material UI Form Interaction Standard -> MUI-First Frontend Delivery
- Testable Evidence Quality Gates -> Contract-First And Testable Delivery
Added sections:
- External Model Availability Gate
- Module README Inventory Discipline
Removed sections:
- None
Templates requiring updates:
- ✅ .specify/templates/plan-template.md
- ✅ .specify/templates/spec-template.md
- ✅ .specify/templates/tasks-template.md
- ⚠ .specify/templates/commands/*.md not present in this checkout
Runtime guidance requiring updates:
- ✅ AGENTS.md
- ✅ README.md
- ✅ docs/README.md
Follow-up TODOs:
- None
-->
# Persona Agent Constitution

## Core Principles

### I. Docs/PRD Source Authority And Reference Routing

`docs/prd/PRD_v8.md` and `docs/prd/Appendix_v8.md` are the only active product
truth sources. Root-level `PRD.md` MUST NOT be recreated. Feishu input examples,
external API call examples, and provider request conventions MUST be read from
`docs/reference/` before implementing ingestion, parser, or provider-facing
work. Historical parent-directory docs are context only and are not runtime,
package, test, or API authority for this TypeScript monorepo.

### II. Evidence-First Persona Memory

Persona behavior MUST be grounded in canonical conversation evidence. Formal
persona objects MUST be derived through local observation, validation, indexing,
aggregation, and immutable snapshot commits. Unsupported claims MUST use bounded
or no-answer behavior.

### III. External Model Availability Gate

Before starting implementation tasks, agents and developers MUST test every
external model/provider referenced by `.env`, `.env.local`, or documented local
runtime configuration. This includes, but is not limited to, `TEXT_BASE_URL`,
`TEXT_ENDPOINT_ID`, and `TEXT_API_KEY`. If any required provider is missing,
unhealthy, unauthorized, or unreachable, implementation MUST pause and request
user assistance. Provider-backed work MUST NOT silently fall back to hardcoded
mock responses unless the active spec explicitly defines an offline mock mode.

### IV. MUI-First Frontend Delivery

Before developing frontend UI components, developers MUST consider whether
Material UI components can accelerate delivery while preserving product quality.
All new or materially changed frontend form surfaces MUST use MUI components for
controls, menus, loading, empty, disabled, validation, and error states.
Transfer, reorder, or compare interactions MUST provide accessible
MUI-compatible interaction patterns before custom controls are introduced.

### V. Module README Inventory Discipline

Every module directory directly under `apps/` and `packages/` MUST maintain a
local `README.md`. Each README MUST record the current code files stored in that
module, the business logic each file implements, module dependencies, and known
consumers. After editing code in a module directory, the same change MUST verify
that module's README is current and update it when file inventory, behavior,
dependencies, or consumers change.

### VI. Contract-First And Testable Delivery

Shared API, job, UI, and persistence shapes MUST be represented in
`packages/contracts` before route, worker, DB, or UI code depends on them. Each
delivered slice MUST include relevant contract, unit, integration, browser, or
eval checks. Evidence flows MUST test unsupported evidence, ambiguous speakers,
unconfirmed bindings, invalid provider output, incorrect quote references, and
snapshot reproducibility when those states are in scope.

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
- Tasks that touch Feishu input parsing or provider calls must cite the relevant
  `docs/reference/` material.
- Before implementation starts, external provider availability must be checked
  from the active environment. Unavailable providers block implementation until
  the user resolves configuration or explicitly changes scope.
- Code edits under `apps/*` or `packages/*` must be paired with a README
  freshness check for that module.
- Exceptions must be documented with mitigation.
- Before implementation completion, relevant validation commands must pass or the
  failure must be reported.

## Governance

This constitution supersedes conflicting generated plans and local conventions.
Amendments require updating this file and affected templates or runtime guidance
in the same change.

**Version**: 3.0.0 | **Ratified**: 2026-06-26 | **Last Amended**: 2026-06-27
