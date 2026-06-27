# Domain V1

Status: Accepted
Owner: Product + Backend + Data
Last Updated: 2026-06-27
Applies To: Persona Agent v8 domain model and source of truth
Depends On: `../product/product_scope_v1.md`, `../../prd/PRD_v8.md`
Blocks: Runtime flow, API contract, database schema, implementation slices
Decision State: Accepted

## 1. Executive Summary

The domain is evidence-grounded persona memory. Raw user input becomes canonical
conversation evidence; only validated evidence becomes observations; only
aggregated observations become persona patterns; only atomic commits update the
active persona head.

## 2. Current Reality

Current route handlers expose v8 DTO-shaped behavior. The target domain requires
Postgres-backed source, timeline, evidence, observation, commit, document,
answer, and audit records before implementation can be called complete.

## 3. Target State

### 3.1 Core Entities

| Entity | Meaning | Source of truth |
| --- | --- | --- |
| Workspace | Scope for people, sources, commits, answers, export and purge | Postgres `workspaces` |
| SourceDocument | Uploaded or system-generated input source and lifecycle | Postgres `source_documents` |
| CanonicalTimelineMessage | Normalized message and source span | Postgres `canonical_timeline_messages` |
| PersonEntity | Stable person identity inside a workspace | Postgres `people` |
| SpeakerPersonBinding | Source speaker to person/unknown/ignore decision | Postgres `speaker_person_bindings` |
| AnalysisLens | Current analysis roles and purpose | Postgres `analysis_lenses` |
| EvidenceWindow | Deterministic local context container | Postgres `evidence_windows` |
| ProviderTrace | Provider request/response and parse audit | Postgres `provider_traces` |
| EvidenceRef | Verified quote reference to canonical message | Postgres `evidence_refs` |
| ObservationRecord | Validated observation with injected person/domain/window metadata | Postgres `observation_records` |
| PersonEvidenceIndex | Lookup and dedupe index for person/evidence roles | Postgres `person_evidence_index` |
| PersonaRepositoryCommit | Immutable workspace commit | Postgres `persona_repository_commits` |
| PersonaSnapshot | Logical snapshot for one person in one commit | Postgres `persona_snapshots` |
| PersonaHead | Active commit pointer | Postgres `persona_heads` |
| PersonaDocument | Commit-pinned read model for UI/answer/export | Postgres `persona_documents` |
| PersonaAnswer and AnswerTrace | Commit-pinned answer and retrieval/audit trace | Postgres `persona_answers`, `answer_traces` |
| QueueOutbox | Durable DB-to-queue publication request | Postgres `queue_outbox` |

### 3.2 Aggregates And Invariants

- Source aggregate: SourceDocument plus timeline and import quality. Timeline is immutable after merge.
- Identity aggregate: PersonEntity, speaker bindings, analysis lens, and correction messages. Lens roles never mutate person identity.
- Evidence aggregate: EvidenceWindow, ProviderTrace, EvidenceRef, ObservationRecord, rejection rows, and PersonEvidenceIndex.
- Persona aggregate: commit, snapshots, documents, and head update. Head movement is atomic with commit finalization.
- Answer aggregate: answer, trace, evidence gaps, and provider trace if used. Answer always pins personaCommitId.

Invariants:

- Provider output is never final persona memory.
- CandidateObservation never bypasses validation into PersonaDocument or Answer.
- IdentityFact can only be sourced from EvidenceRef.
- EvidenceSupportSummary numbers are system-computed.
- Historical evidence, observations, snapshots, commits, documents, and answer traces are immutable.
- P0 history is linear; branch/rebase/replay is rejected as P1.

### 3.3 Commands And Events

| Command/Event | Trigger | Effect |
| --- | --- | --- |
| Import source | User uploads Feishu text or JSONL | Create staged source and normalization job/outbox |
| Normalize source | Worker consumes import job | Create canonical timeline and import quality report |
| Confirm binding | User confirms bind/create/unknown/ignore | Persist binding decision |
| Create lens | User selects perspective/target/context/excluded | Persist analysis lens |
| Build windows | User starts analysis or worker continues import | Persist deterministic windows |
| Extract window | Worker calls provider | Persist provider trace and parse status |
| Validate observation | Worker validates candidate | Persist EvidenceRef, ObservationRecord, index, or rejection |
| Aggregate persona | Worker processes evidence index | Build profile candidates and snapshot seed |
| Finalize commit | Merge/correction/restore/no-change | Create commit/snapshots/documents/head transaction |
| Read document | User opens profile or answer flow | Read commit-pinned PersonaDocument |
| Ask answer | User asks question against commit | Persist answer and trace |
| Purge workspace | User/admin deletes workspace | Delete workspace-owned rows and audit proof |

### 3.4 Data Lifecycle

```text
source input
-> SourceDocument staged
-> CanonicalTimelineMessage
-> SpeakerPersonBinding + AnalysisLens
-> EvidenceWindow
-> ProviderTrace + CandidateObservation audit
-> EvidenceRef + ObservationRecord + PersonEvidenceIndex
-> PersonaRepositoryCommit + PersonaSnapshot + PersonaDocument + PersonaHead
-> PersonaAnswer + AnswerTrace
-> export or workspace purge
```

## 4. Contracts / Interfaces

| Interface | Domain fact exposed | Owner |
| --- | --- | --- |
| `POST /api/workspaces/{workspaceId}/sources` | Source import and staged lifecycle | API/Data |
| `POST /api/workspaces/{workspaceId}/people` | PersonEntity creation | API/Identity |
| `POST /api/workspaces/{workspaceId}/speaker-bindings` | Binding command | API/Identity |
| `POST /api/workspaces/{workspaceId}/analysis-lenses` | Lens command | API/Identity |
| `POST /api/workspaces/{workspaceId}/evidence-windows/build` | Window build command | API/Worker |
| `POST /api/workspaces/{workspaceId}/window-extractions` | Provider output parse/audit | API/AI |
| `POST /api/workspaces/{workspaceId}/observations/validate` | Evidence validation | API/Core |
| `POST /api/workspaces/{workspaceId}/persona-commits/build` | Commit finalization | API/Core/Data |
| `POST /api/workspaces/{workspaceId}/persona-documents/build` | Commit-pinned read model | API/Core/Data |
| `POST /api/workspaces/{workspaceId}/persona-answers` | Commit-pinned answer | API/AI/Core |

## 5. Implementation Slices

| Slice | Domain responsibility | Notes |
| --- | --- | --- |
| DB import foundation | Source, timeline, quality, outbox | First database-backed slice |
| Identity and lens | People, bindings, lenses, correction input | Blocks formal persona memory |
| Evidence windows | Deterministic windows | Blocks provider extraction |
| Evidence validation | EvidenceRef, ObservationRecord, index | Blocks aggregation |
| Commit/read model | Commit, snapshot, head, PersonaDocument | Blocks UI/answer completion |
| Answer/governance | AnswerTrace, export, purge | Release hardening |

## 6. Acceptance Tests

- Source-of-truth invariants are enforced through repositories.
- Mutations preserve lifecycle and version rules.
- Commit/head atomicity is covered by integration tests.
- Quote mismatch cannot create EvidenceRef.
- Duplicate evidence cannot inflate summary counts.

## 7. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| Physical snapshot storage shape | Data | Store full logical snapshot first; optimize copy-on-write after MVP |
| Raw source body storage | Product + Security + Data | Store in DB for local MVP with redacted logs; revisit before external exposure |

## 8. Related Docs

- `runtime_flow_v1.md`
- `backend_v1.md`
- `../contracts/contract_mapping_v1.md`
