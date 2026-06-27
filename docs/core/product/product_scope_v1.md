# Product Scope V1

Status: Accepted
Owner: Product
Last Updated: 2026-06-27
Applies To: Persona Agent v8 P0/MVP scope
Depends On: `original_prd.md`, `../../prd/PRD_v8.md`
Blocks: Domain and runtime architecture
Decision State: Accepted

## 1. Executive Summary

Persona Agent v8 turns timestamped real conversations into auditable persona
memory. P0 proves one evidence-first loop: import conversation evidence, bind
speakers to stable people, build local evidence windows, extract candidate
observations, validate quotes, aggregate evidence, create immutable commits,
read PersonaDocuments, and answer questions against a pinned commit.

## 2. Current Reality

The codebase has a v8 shell with TypeScript contracts, Hono API routes, Next.js
React/MUI web pages, and deterministic policy helpers. Several flows are still
DTO-shaped and must be moved behind Postgres repositories and BullMQ jobs before
they count as implementation-complete.

## 3. Target State

The V1 product loop is:

```text
Feishu or JSONL input
-> SourceDocument and canonical timeline
-> speaker binding and analysis lens
-> deterministic EvidenceWindow build
-> provider-backed CandidateObservation
-> schema, numeric, quote, identity, and domain validation
-> EvidenceRef, ObservationRecord, PersonEvidenceIndex
-> aggregation and Snapshot Commit
-> PersonaDocument, Evidence Drawer, Version History
-> commit-pinned Persona Answer
```

## 4. User Stories

| ID | User story | Priority |
| --- | --- | --- |
| U1 | As a user, I can import Feishu or JSONL conversations and see import quality before merge. | P0 |
| U2 | As a user, I can bind source speakers to stable people, unknown, or ignore. | P0 |
| U3 | As a user, I can choose an analysis lens without changing person identity. | P0 |
| U4 | As a reviewer, I can inspect evidence windows, provider output status, rejected observations, and accepted EvidenceRefs. | P0 |
| U5 | As a user, I can read a PersonaDocument with evidence summaries and open evidence to the original quote. | P0 |
| U6 | As a user, I can restore a historical commit and preserve linear history. | P0 |
| U7 | As a user, I can ask an answer against a specific persona commit and receive direct, applied, bounded, or no-answer output. | P0 |

## 5. Demo Scope

```text
standard Feishu fixture or JSONL fixture
-> persisted import and canonical timeline
-> binding/lens
-> persisted evidence windows
-> provider trace or controlled provider-boundary test
-> validated EvidenceRef and ObservationRecord
-> persona commit and document
-> profile, evidence drawer, answer trace
```

## 6. Non-Goals

- Clinical personality diagnosis.
- MBTI, Big Five, Agentopia traits, life simulation, rewards, assets, economy, or social scoring as P0 facts.
- Provider-authored confidence, stability, free dimensions, or generated subject identities.
- Branch, rebase, cherry-pick, history rewrite, or selective source replay in P0.
- Final browser-visible workflows backed by sample data instead of runtime state.
- Vector DB, graph DB, simulation engine, RL pipeline, or separate environment model service in P0.

## 7. Acceptance Tests

- Import creates a durable staged source and import quality report.
- Repeated import of the same fixture keeps stable message ids.
- Unconfirmed speaker cannot enter formal persona memory.
- Provider forbidden fields are rejected.
- Quote mismatch does not create EvidenceRef.
- Duplicate source span in overlapping windows does not inflate evidence.
- Commit transaction failure does not move PersonaHead.
- PersonaDocument read by historical commit is reproducible.
- Answer without personaCommitId is rejected.
- Workspace purge removes workspace-owned rows.

## 8. Open Decisions

| Decision | Owner | Current recommendation |
| --- | --- | --- |
| First external exposure mode | Product + Security | Local-only until auth and privacy policy are accepted |
| OpenAPI timing | API + Frontend | Generate after behavior-level contract mapping is accepted |

## 9. Related Docs

- `prd_traceability_v1.md`
- `../architecture/domain_v1.md`
- `../contracts/contract_mapping_v1.md`
