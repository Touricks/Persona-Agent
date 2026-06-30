# ADR-007: Trace Console Is Read-Only

Status: accepted and implementation-synced in v10

## Decision

Trace Console is a read-only, data-backed inspection surface over persisted product trace rows. It replaces `/test` and manual DTO construction as the developer audit path.

## Rationale

Manual DTO builders and `/test` routes make it too easy to inspect synthetic state that is not reachable through the final runtime chain. PersonaMemory v10 needs audit views that prove import, binding, profile build, provider trace, version, queue, worker, and Persona Chat state came from product-owned tables and controlled workflow boundaries.

## Consequences

- Product API exposes GET-only Trace Console routes.
- Trace Console repositories use SELECT-only read methods.
- Web Trace Console surfaces render persisted read models and do not provide write controls or free-form DTO builders.
- Contract rejection, fixture reports, and synthetic edge cases remain automated test or CLI/CI artifacts.
- Persona Chat trace views must expose reply-status toolcall visibility before final Persona messages.
- `/test` must not return as another route name or page for manual product-state construction.
