# Job Contracts: Evidence-Grounded Persona Memory

## Contract Style

Worker jobs are queued by name and payload schema. Queue names must originate
from `packages/contracts`. Jobs must be idempotent and safe to retry.

## Queues

| Queue | Phase | Purpose | Payload |
| --- | --- | --- | --- |
| `import-normalization` | 1 | Convert source input to canonical timeline and import quality report. | `{ workspaceId, sourceDocumentId, importFormat, parserPolicyVersion }` |
| `evidence-window-build` | 3 | Build deterministic EvidenceWindows. | `{ workspaceId, sourceDocumentId, analysisLensId, windowPolicyVersion }` |
| `window-extraction-orchestration` | 3 | Fan out domain extraction jobs per window and target person. | `{ workspaceId, sourceDocumentId, analysisLensId, windowIds, targetPersonIds }` |
| `observation-validation` | 4 | Validate provider candidates and create evidence records. | `{ workspaceId, providerTraceId, windowId, personId, domain }` |
| `person-evidence-indexing` | 4 | Write person evidence index rows and dedupe metadata. | `{ workspaceId, observationRecordIds }` |
| `cross-window-aggregation` | 5-8 | Aggregate validated observations into persona patterns. | `{ workspaceId, personId, domain, policyVersion }` |
| `persona-snapshot-build` | 8 | Build immutable snapshots for affected people. | `{ workspaceId, parentCommitId, trigger, affectedPersonIds }` |
| `persona-document-build` | 8-9 | Assemble PersonaDocument read models for UI and answer. | `{ workspaceId, personId, personaCommitId }` |
| `evaluation` | 9-10 | Run audit and eval fixtures for release gates. | `{ workspaceId, fixtureSetId, gateName }` |

## Retry Rules

- Import normalization must not create duplicate canonical messages for the same
  source hash and parser policy.
- Evidence window build must be deterministic for the same source and policy.
- Observation validation must not create duplicate EvidenceRefs for the same
  dedupe key.
- Snapshot build must not move PersonaHead until the full commit transaction
  succeeds.
- Answer generation jobs, if introduced, must pin `personaCommitId` before
  provider calls.

## Failure Rules

- Provider unavailable: mark provider-backed jobs blocked and surface a
  provider-unavailable reason. Do not fall back to hardcoded mocks.
- Schema validation failed: store provider trace and rejection reason, but do
  not create ObservationRecord.
- Quote validation failed: create rejection audit only.
- Commit failed: leave PersonaHead unchanged.
