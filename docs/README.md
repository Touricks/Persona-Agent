# Persona Agent Project Docs

Status: active
Owner: Project team
Last Updated: 2026-06-26
Applies To: `person-agent`
Depends On: `../PRD.md`
Decision State: accepted

`PRD.md` is the product source of truth for the v8 restart. The only active
appendix is `docs/prd/Appendix_v8.md`.

## Current Doc Map

- `docs/prd/Persona_Agent_PRD_v8_Fixed.md`: archived copy of the v8 PRD text now mirrored into `PRD.md`.
- `docs/prd/Appendix_v8.md`: quality metrics, roadmap, and DTO consumption matrix.
- `docs/frontend/ui-governance.md`: MUI interaction rules for the next web surfaces.
- `docs/ownership/team-ownership.md`: owner boundaries for the retained monorepo shell.
- `docs/ownership/change-policy.md`: order of work for v8 contract-first changes.
- `docs/decisions/ADR-0001-monorepo-ownership.md`: accepted monorepo ownership decision.

## Current Implementation State

The repository is intentionally reduced to a v8 Phase 0 shell. The next product
work should create `specs/003-evidence-grounded-persona-memory/` from `PRD.md`
and start with contract freeze, numeric guard policy, and snapshot commit
semantics before rebuilding feature workflows.
