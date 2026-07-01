# Decisions

Status: Accepted synthesis
Owner: Architecture maintainers
Last Updated: 2026-07-01
Applies To: PersonaMemory v10 architecture decisions
Depends On: `docs/persona_memory_v10/adr/`
Blocks: Product or architecture changes that conflict with accepted ADRs
Decision State: Accepted

## 1. Accepted Decisions

| ADR | Decision |
|---|---|
| ADR-001 | Persona Agent is the product frame; profile report is only a memory surface. |
| ADR-002 | Workspace roles use `target`, `context`, and `other` profile participation classes. |
| ADR-003 | Long-term memory updates come from conversation sources, not arbitrary manual patches. |
| ADR-004 | PersonaDocument is the commit-pinned profile snapshot. |
| ADR-005 | Reply status is a required toolcall before final chat response. |
| ADR-006 | DeepAgent is orchestrator only, not product truth. |
| ADR-007 | Trace Console is read-only. |

## 2. UI Migration Decisions

- `Profile Build` and `Profile Preview` are separate modules.
- `Profile Preview` is the user-facing five-domain dashboard.
- `Trace Console` is an audit surface, not a repair or write surface.
- `other` never appears as a Role Registry person or profile participant.
- Chat transcript import is explicit and confirmation-gated.

## 3. Decision Change Rule

When changing any accepted decision, update both:

1. the source ADR under `docs/persona_memory_v10/adr/`;
2. this `docs/core/` synthesis and migration report.
