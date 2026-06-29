# Research: Workbench Data-Backed Fields

## Decision 1: Formal workbench consumes backend read models

**Decision**: Add a backend `WorkbenchReadiness` read model for formal persona pages instead of letting browser code construct evidence, persona, commit, or trace DTOs.

**Rationale**: PRD v8 requires ingestion, reflection, critic, storage, aggregation, commit, and answer to be explicit boundaries. Current formal browser code in `apps/web/app/persona/[personId]/page.tsx` assembles `PersonaCommitBuildRequest` and `PersonaEvidenceTrace` from form fields, which bypasses those boundaries.

**Alternatives considered**:

- Keep the current form but validate more aggressively: rejected because the browser would still be the source of evidence and snapshot state.
- Move all fields into hidden form inputs: rejected because hidden manual state is still manual state.

## Decision 2: Commit selection is a repository selector, not a text field

**Decision**: Formal answer UI selects active head or a backend-provided version option; it never exposes raw `personaCommitId` text entry.

**Rationale**: PRD v8 requires answers to pin `personaCommitId`, but pinning means a deterministic commit reference from PersonaHead/Version History, not arbitrary user input.

**Alternatives considered**:

- Keep `Persona commit id` text input for debugging: rejected for formal route; debugging belongs in `/test` or developer-audit surfaces.

## Decision 3: Answer mode is output and policy state

**Decision**: Formal users enter the question only. `direct`, `applied`, `bounded`, and `no_answer` are returned by answer policy/critic and displayed as result state.

**Rationale**: PRD v8 section 16.8 treats bounded and no-answer as evidence sufficiency outcomes. Letting users choose them as request mode confuses policy output with UI input.

**Alternatives considered**:

- Keep requested mode as an advanced control: rejected for P0 formal workbench. A future developer-only control can live outside the formal path if explicitly specified.

## Decision 4: Low-level fixture tooling remains test-only

**Decision**: Manual timeline, candidate observation, provider output, evidence ref, and commit payload construction may remain only in `/test` or explicitly labeled developer-audit pages.

**Rationale**: PRD v8 includes `/test` as an audit console. The issue is not that low-level tools exist; the issue is that production-like workbench pages currently depend on them.

**Alternatives considered**:

- Delete all manual fixture tools: rejected because contract and critic validation still need transparent audit surfaces.

## Decision 5: Use existing MUI primitives

**Decision**: Use installed MUI controls for selectors, status tables, alerts, disabled actions, loading states, and empty states. Do not add a new grid package for this feature.

**Rationale**: The required UI is status and selection heavy, not spreadsheet-like. Existing `@mui/material` components satisfy the constitution without expanding dependency surface.

**Alternatives considered**:

- Add a data-grid dependency: rejected until the field matrix needs sorting/filtering at scale.

## Decision 6: Provider gate blocks provider-backed implementation

**Decision**: Planning can proceed without provider checks, but implementation tasks that call provider-backed orchestration must inspect active environment and verify configured provider endpoints first.

**Rationale**: The repository constitution and AGENTS.md require provider availability checks before provider-backed work. This feature may touch extraction or answer provider paths.

**Alternatives considered**:

- Use mocks for missing provider configuration: rejected by the no mock final-chain gate.
