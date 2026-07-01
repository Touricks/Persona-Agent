# Domain Docs

This repo has one active product-domain documentation package for PersonaMemory
v10. Engineering skills should treat the files under `docs/persona_memory_v10/`
as the domain source of truth before changing product behavior.

## Read first

- `docs/persona_memory_v10/product/PRD_v10.md` for current product behavior.
- `docs/persona_memory_v10/architecture/` for module architecture and workflow boundaries.
- `docs/persona_memory_v10/adr/` for accepted architecture decisions.
- `docs/reference/` before editing ingestion, parser, provider, or API-call behavior.

## ADR routing

Read ADRs that touch the area being changed. For Profile Build and Persona memory
work, prioritize:

- `docs/persona_memory_v10/adr/ADR-003-conversation-only-memory-update.md`
- `docs/persona_memory_v10/adr/ADR-004-persona-document-as-snapshot.md`
- `docs/persona_memory_v10/adr/ADR-007-trace-console-read-only.md`

## Vocabulary

Use concrete project terms from the v10 docs, including `Conversation Source`,
`Source Speaker`, `Workspace Role`, `RoleProfileClass`, `Profile Build`,
`PersonaDocument`, `PersonaVersionCommit`, `PersonaHead`, `Trace Console`,
`EvidenceRef`, and `ObservationRecord`.

If a requested behavior conflicts with the PRD or an ADR, call out the conflict
before implementing.
