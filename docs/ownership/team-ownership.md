# Team Ownership

Status: active
Owner: Project team
Last Updated: 2026-06-27
Applies To: `person-agent`
Depends On: `../README.md`, `../prd/PRD_v8.md`
Decision State: accepted

## Owners

| Role | Working Name | Primary Outcome |
| --- | --- | --- |
| A | Frontend/Product Owner | v8 workflows are understandable, inspectable, and MUI-compliant. |
| B | Backend/Contracts/Data Owner | DTOs, API boundaries, persistence shape, and failure states are reliable. |
| C | AI/Evidence/Evaluation Owner | Extraction requests, validation policies, and evidence audits are measurable. |

## Folder Ownership

| Folder | Primary Owner | Required Reviewers |
| --- | --- | --- |
| `apps/web/`, `packages/ui/` | A | B for contract state, C for evidence semantics |
| `apps/api/`, `packages/contracts/`, `packages/db/` | B | A for visible state, C for evidence and answer boundaries |
| `apps/worker/`, `packages/persona-core/`, `packages/ai/` | C | B for contracts/data writes, A for visible diagnostics |
| `docs/`, `specs/`, `tests/` | Shared | Owner of affected runtime surface |

## Shared v8 Concepts

Cross-owner review is required for `PersonEntity`, `SpeakerPersonBinding`,
`AnalysisLens`, `EvidenceWindow`, `CandidateObservation`, `EvidenceRef`,
`ObservationRecord`, `PersonEvidenceIndex`, `PersonaSnapshot`,
`PersonaRepositoryCommit`, `PersonaHead`, `PersonaDocument`, `PersonaAnswer`,
and `NumericContentGuardPolicy`.
