# ADR-007: Trace Console Is Read-Only

Status: Accepted
Owner: Architecture and product maintainers
Last Updated: 2026-07-12
Applies To: All Trace product routes and views
Depends On: ADR-022 for workspace model-call persistence/read semantics
Blocks: Trace mutation controls, synthetic trace builders, and `/test` replacement routes
Decision State: Accepted

## Decision

Trace is a read-only, data-backed inspection surface over the canonical
workspace model-call read model defined by ADR-022. It replaces `/test` and
manual DTO construction for inspecting real model interactions; it is not a
general business-workflow audit path.

## Rationale

Manual DTO builders and `/test` routes make it too easy to inspect synthetic
state that is not reachable through the final runtime chain. Prompt iteration
needs an ownership-checked view of the actual server-redacted request/response
attempt captured at the provider boundary. Import, binding, Profile Build,
version, queue, worker, and Persona Chat business state remain in their own
domain read models; a future cross-workflow Operations/Audit product requires a
separate specification.

## Consequences

- Product API exposes only the GET model-call list/detail Trace routes.
- Trace reads canonical metadata/snapshot projections without mutating provider, workflow, or business state.
- Web Trace surfaces render persisted model-call read models and do not provide write controls or free-form DTO builders.
- Contract rejection, fixture reports, and synthetic edge cases remain automated test or CLI/CI artifacts.
- Workspace model-call Trace is the canonical model-interaction observatory
  defined by ADR-022. Its primary timeline is model calls only; any later
  business Operations/Audit surface is separately specified and is not a
  compatibility source for this route.
- Persona Chat may show its reply-status context on its own business page. It
  does not require a Chat-nested Trace route after ADR-022 clean cutover.
- `/test` must not return as another route name or page for manual product-state construction.

## Related Sources

- `docs/core/decisions/ADR-022-workspace-model-call-observability.md`
- `docs/core/techstack/07-trace-console-local-workspaces.md`
