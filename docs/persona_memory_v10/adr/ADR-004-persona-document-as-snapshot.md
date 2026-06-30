# ADR-004: PersonaDocument as Snapshot

Status: accepted in v10 draft

## Decision

`PersonaDocument` is the commit-pinned snapshot content. Product DTO no longer exposes `PersonaSnapshot`.

## Consequences

- Version metadata lives in `PersonaVersionCommit`.
- Active pointer lives in `PersonaHead`.
- Restore moves head to an existing commit and writes audit.
- Optional storage blocks remain internal only.
