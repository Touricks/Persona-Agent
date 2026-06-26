# Persona Agent Project Docs

Status: active
Owner: Project team
Last Updated: 2026-06-27
Applies To: `person-agent`
Depends On: `prd/PRD_v8.md`
Decision State: accepted

`docs/prd/PRD_v8.md` is the product source of truth for the v8 restart. The only
active appendix is `docs/prd/Appendix_v8.md`. The root `PRD.md` has been removed
and must not be recreated.

## Current Doc Map

- `docs/prd/PRD_v8.md`: active v8 PRD and product source of truth.
- `docs/prd/Appendix_v8.md`: quality metrics, roadmap, and DTO consumption matrix.
- `docs/reference/`: Feishu input examples and external API calling references.
- `docs/frontend/ui-governance.md`: MUI interaction rules for the next web surfaces.
- `docs/ownership/team-ownership.md`: owner boundaries for the retained monorepo shell.
- `docs/ownership/change-policy.md`: order of work for v8 contract-first changes.
- `docs/decisions/ADR-0001-monorepo-ownership.md`: accepted monorepo ownership decision.

## Current Implementation State

The repository is intentionally reduced to a v8 Phase 0 shell. The next product
work should create `specs/001-evidence-grounded-persona-memory/` from
`docs/prd/PRD_v8.md` and start with contract freeze, numeric guard policy, and
snapshot commit semantics before rebuilding feature workflows.
