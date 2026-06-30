# ADR-006: DeepAgent Is Orchestrator, Not Truth

Status: accepted in v10 draft

## Decision

DeepAgent is used for Persona Chat orchestration and controlled workflow tool orchestration. It is not product memory truth, prompt/schema truth, or database authority.

## Consequences

- Profile read tools return string ProfileBlocks.
- Workflow write tools are restricted and idempotent.
- Prompt/tool/schema registry remains repository-controlled.
- Postgres remains durable product truth.
