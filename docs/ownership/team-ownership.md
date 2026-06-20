# Team Ownership

Status: draft
Owner: Project team
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `../README.md`, `../../PRD.md`
Blocks: parallel MVP implementation
Decision State: proposed

This project uses three implementation owners. Use real names later if the team
wants, but keep the role boundaries stable.

## Owners

| Role | Working Name                  | Primary Outcome                                                                                   |
| ---- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| A    | Frontend/Product Owner        | The demo workflow is understandable, polished, and reviewable.                                    |
| B    | Backend/Contracts/Data Owner  | Product state, API contracts, persistence, and failure states are reliable.                       |
| C    | AI/Retrieval/Evaluation Owner | Parser, evidence, extraction, memory patch policy, answer policy, and demo quality are auditable. |

## Folder Ownership

| Folder                   | Primary Owner           | Required Reviewers                                                              | Notes                                                                |
| ------------------------ | ----------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `apps/web/`              | A                       | B for API contract usage, C for evidence/answer display semantics               | Next.js app and visible Judgment Transfer Console.                   |
| `packages/ui/`           | A                       | B when props encode contract state, C when evidence/correction semantics appear | Shared MUI workflow primitives.                                      |
| `apps/api/`              | B                       | A for user-visible states, C for AI job/provider boundaries                     | Hono routes and workflow orchestration.                              |
| `packages/contracts/`    | B                       | A and C                                                                         | Zod schemas, API DTOs, workflow statuses, answer modes.              |
| `packages/db/`           | B                       | C for retrieval/evidence schema, A for fields shown directly in UI              | Drizzle schema, migrations, repositories.                            |
| `apps/worker/`           | C                       | B for queue/contracts/data writes, A for user-visible job states                | Async parser, extraction, memory writing, retrieval, and eval jobs.  |
| `packages/persona-core/` | C                       | B for persistence-facing types, A for UI-facing semantics                       | Domain policies, memory policy, and deterministic AI-adjacent logic. |
| `docs/`                  | Shared                  | Owner of affected area                                                          | Product and architecture docs.                                       |
| `tests/`                 | Owner of tested surface | Owner of adjacent surface                                                       | Contract, unit, integration, e2e, and eval tests.                    |

## Shared Concepts

The following concepts require cross-owner review because mistakes here break the
product boundary:

- `Persona Workspace`
- `Source Document`
- `Canonical Timeline`
- `Speaker Binding`
- `Evidence Span`
- `Personality Orientation`
- `Attitude Card`
- `Transfer Question`
- `Transfer Answer`
- `Feedback Event`
- `Correction Guidance`
- `Memory Document`
- `Memory Entry`
- `Memory Patch`
- `MemoryIndexer`
- `Evidence Gap`

## Implementation Notes

Current MVP slices are intentionally contract-first:

- Workspace orientation is owned by B for schema/API persistence, A for MUI setup
  fields and assumption labels, and C for the policy that prevents orientation
  from changing answer mode or overriding reviewed evidence.
- Evidence gaps are owned by C for no-answer detection and question
  normalization, B for `EvidenceGap` contracts/repository/API routes, and A for
  `/test` audit rendering.
- Memory Document remains B/C-owned: B protects source-linked persistence and
  version shape, while C controls patch validation and the no-op `MemoryIndexer`
  boundary.
- `/test` audit pages are implementation support surfaces; they may use static
  demo data when validating UI contracts, but API/integration tests must exercise
  the shared contracts and in-memory repositories.

## Review Rules

- A change to `packages/contracts` requires A, B, and C awareness before merge.
- A database schema change requires B ownership and at least one affected consumer review.
- A visible frontend state change requires A ownership and B review if it maps to API state.
- Parser, extraction, retrieval, and answer-mode changes require C ownership.
- Memory Document schema, patch application, or MemoryIndexer changes require B and C review.
- Cache and queue changes are runtime support changes, not new product fact sources.
- No code under `person-agent/` should import parent-directory Python, Neo4j, Qdrant,
  or legacy memory/persona modules unless the task explicitly requests integration.

## Conflict Resolution

If an item has unclear ownership, classify it by the artifact it must make true:

- User-visible workflow or UI state: A.
- API, persistence, contracts, workflow status, error model: B.
- Evidence quality, extraction, retrieval, answer correctness, eval: C.

If the artifact crosses all three, put the contract in `packages/contracts`, the
deterministic policy in `packages/persona-core`, the storage shape in `packages/db`,
and the visible rendering in `apps/web` or `packages/ui`.
