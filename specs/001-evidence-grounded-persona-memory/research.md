# Research: Evidence-Grounded Persona Memory Roadmap

## Decision: Use `docs/prd/PRD_v8.md` and Appendix v8 as the only product source

**Rationale**: The project constitution marks `docs/prd/PRD_v8.md` and
`docs/prd/Appendix_v8.md` as the active truth sources. Root `PRD.md` has been
removed. Appendix v8 contains the expanded roadmap, quality gates, and DTO
consumption matrix required to turn the PRD into implementation phases.

**Alternatives considered**:
- Recreate root `PRD.md`: rejected by constitution.
- Use older Spec Kit packages: rejected because `specs/001` and `specs/002`
  were cleaned up as obsolete.

## Decision: Implement the roadmap as one P0 feature package with phase gates

**Rationale**: The PRD roadmap is a single end-to-end evidence pipeline. Splitting
each phase into unrelated feature packages would weaken cross-phase contracts
for DTOs, evidence validation, snapshot commits, and answer traces. This feature
package preserves the full P0 roadmap while allowing later `tasks.md` generation
to split work by phase.

**Alternatives considered**:
- One Spec Kit package per phase: rejected for this planning step because the
  user asked to write the roadmap into the Specify system, not start a single
  implementation phase.
- A plan-only roadmap without spec/data/contracts: rejected because
  `speckit-plan` requires Phase 0 and Phase 1 design artifacts.

## Decision: Keep the existing TypeScript monorepo stack

**Rationale**: The v0_0626 cleanup intentionally retained the TypeScript
monorepo shell. The PRD explicitly lists Node.js >=25, pnpm 10.14.0, Docker,
PostgreSQL, Redis, and external text provider environment variables as the P0
runtime stack.

**Alternatives considered**:
- Add vector DB or graph DB: rejected by PRD P0 non-goals.
- Add separate environment model or simulation service: rejected by PRD P0
  boundaries.
- Move to a new repository: rejected by prior cleanup direction.

## Decision: Contract-first implementation begins with Phase 0

**Rationale**: API routes, worker jobs, DB schema, UI read models, and tests all
share DTOs. Phase 0 freezes DTOs, provider schemas, Numeric Content Guard,
IdentityPolicy, and Snapshot Commit boundaries before runtime code consumes
them.

**Alternatives considered**:
- Build API and UI first, then extract DTOs: rejected because it would create
  duplicate runtime-specific shapes.
- Keep contracts loose until provider prompts stabilize: rejected because
  provider output must be constrained before it can enter long-term memory.

## Decision: Use `docs/reference/` for Feishu input and provider API behavior

**Rationale**: The constitution requires parser and provider work to consult
`docs/reference/`. This directory contains the Feishu input example and the
Responses API request/response examples used by provider-backed implementation.

**Alternatives considered**:
- Reuse examples from deleted root `reference/`: rejected because the material
  now lives under `docs/reference/`.
- Depend only on provider SDK assumptions: rejected because this project uses a
  compressed, project-local Responses API reference.

## Decision: External provider availability blocks provider-backed implementation

**Rationale**: The system must not silently fall back to hardcoded mock model
responses when `.env` or `.env.local` names a real external provider. Planning
can proceed, but implementation tasks that need provider behavior must test
`TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` first.

**Alternatives considered**:
- Always run mocked providers in local development: rejected unless an active
  spec explicitly defines offline mock mode.
- Skip provider health until E2E: rejected because prompt/schema work can drift
  if the real provider interface is unavailable.

## Decision: Treat CandidateObservation as provider proposal, not memory

**Rationale**: The PRD states that providers output local candidates only.
EvidenceRef, ObservationRecord, PersonEvidenceIndex, patterns, snapshots, and
answers must be built by deterministic validation and storage policies.

**Alternatives considered**:
- Let provider output PersonaDocument directly: rejected as unsupported one-shot
  report generation.
- Let CandidateObservation feed Answer directly: rejected because only validated
  read models may be consumed by answers.

## Decision: Snapshot Commit is the versioning boundary for P0

**Rationale**: P0 provides linear immutable commits with restore commits. It does
not support branch, rebase, cherry-pick, history rewrite, or arbitrary source
subtraction. This keeps atomicity and reproducibility testable.

**Alternatives considered**:
- Git-like branch/rebase semantics: rejected by PRD P0 non-goals.
- Direct mutation on correction: rejected because corrections must create new
  canonical messages and new commits.

## Decision: MUI-first UI and audit surfaces

**Rationale**: Frontend governance requires Material UI controls for form
surfaces, loading/error states, drawers, dialogs, tables, and chips. The product
needs dense audit surfaces rather than marketing pages.

**Alternatives considered**:
- Custom UI primitives for every control: rejected unless MUI cannot cover a
  specific interaction.
- A generic chat UI as first surface: rejected because P0 focuses on evidence
  review, binding, audit, profile, and answer trace workflows.

## Decision: Module README inventories are part of implementation completion

**Rationale**: The task code volume is high. Each direct `apps/*` and
`packages/*` module must maintain a README listing files, business logic,
dependencies, and consumers. This reduces drift across long phased work.

**Alternatives considered**:
- Only document final architecture centrally: rejected because local module
  ownership and consumer relationships will change phase by phase.
