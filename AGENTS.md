The previous `specs/` and `docs/core/` artifacts were intentionally removed on
2026-06-19. Treat `PRD.md` as the current product source until a new spec and
architecture package are generated.

## Implementation Boundary

Code under this `person-agent/` directory is an independent TypeScript Spec Kit
implementation. Treat it as separate from the parent repository's Python,
GraphRAG, Neo4j, Qdrant, and legacy memory/persona modules unless the user
explicitly asks to integrate with parent-directory code.

Parent-directory docs such as `../docs/arc_v1.md` may provide historical product
context, but they are not implementation authority for this subproject's
runtime, package structure, tests, or API contracts.

## Frontend UI Governance

Before changing frontend forms, read `.specify/memory/constitution.md`. New or
materially changed form surfaces must use Material UI (MUI) components for
controls, menus, click/loading/error states, and drag-and-drop behavior when
users transfer, reorder, or compare form items.

When the user mentions planning for this project, start from `PRD.md` before
older Spec Kit, GraphRAG, or parent-directory implementation notes.

<!-- SPECKIT START -->

For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
at specs/001-evidence-persona-prd/plan.md

<!-- SPECKIT END -->
