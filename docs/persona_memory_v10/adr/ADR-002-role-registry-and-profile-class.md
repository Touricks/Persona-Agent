# ADR-002: Role Registry and Profile Class

Status: accepted in v10 draft

## Decision

Workspace uses cross-source `WorkspaceRole` plus per-source `SpeakerRoleBinding`. Roles have `target`, `context`, or `other` profile participation class.

## Consequences

- Multiple sources can bind overlapping speaker sets into shared roles.
- Only target roles own PersonaDocument and Persona Agent.
- Context roles can appear in target RelationshipMemory.
- Other roles do not enter profile memory.
