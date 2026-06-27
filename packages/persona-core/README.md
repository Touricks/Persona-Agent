# packages/persona-core

Status: v8 Phase 0 shell
Owner: AI/Evidence/Evaluation
Last Updated: 2026-06-27

## Purpose

Domain-policy package for deterministic persona and evidence logic. Current
Phase 0 through Phase 7 behavior covers reusable result/error helpers, source
import normalization, import quality reports, speaker binding policy, numeric
content guard policy, identity evidence policy, deterministic evidence
validation, five-domain aggregation policies, immutable persona commit
construction, snapshot/document assembly, restore commits, lifecycle display
policy, and commit-pinned answer planning/retrieval records.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map, workspace dependency, and typecheck script. | `@persona-agent/contracts` | Workspace package resolution |
| `src/aggregation/core-profile.ts` | Aggregates validated core ObservationRecords into CoreProfile value patterns with conservative activation, mixed, and needs-more-evidence lifecycle policy. | Node `crypto`, `@persona-agent/contracts`, support summary calculator | Worker aggregation job, aggregation tests |
| `src/aggregation/decision-profile.ts` | Aggregates validated decision ObservationRecords into DecisionProfile fixed-key pattern records. | `@persona-agent/contracts`, non-core aggregation helper | Worker aggregation job, boundary tests |
| `src/aggregation/dialogue-profile.ts` | Aggregates validated dialogue ObservationRecords into DialogueProfile fixed-key pattern records. | `@persona-agent/contracts`, non-core aggregation helper | Worker aggregation job, boundary tests |
| `src/aggregation/non-core-patterns.ts` | Shared non-core AggregatedPersonaPattern builder for dialogue, decision, relationship, and topic domains. | Node `crypto`, `@persona-agent/contracts`, support summary calculator | Domain aggregation modules |
| `src/aggregation/relationship-memory.ts` | Aggregates validated relationship observations into directed ownerPersonId to counterpartPersonId RelationshipMemory records. | `@persona-agent/contracts`, non-core aggregation helper | Worker aggregation job, relationship tests |
| `src/aggregation/topic-memory.ts` | Aggregates validated topic observations into person plus topic scoped TopicMemory records without global promotion. | `@persona-agent/contracts`, non-core aggregation helper | Worker aggregation job, topic tests |
| `src/answer/answer-policy.ts` | Selects direct, applied, bounded, or no_answer mode from retrieved commit evidence and evidence gaps without probability wording. | `@persona-agent/contracts` types | Answer API, reproducibility tests |
| `src/answer/answer-records.ts` | Builds deterministic PersonaAnswer and AnswerTrace records pinned to personaCommitId, retrieval ids, boundary notes, policy version, and generated time. | Node `crypto`, `@persona-agent/contracts`, answer policy | Answer API, answer reproducibility tests |
| `src/answer/evidence-retrieval.ts` | Retrieves commit-scoped answer context from PersonaDocument identity facts and evidence gaps for the Phase 7 answer boundary. | `@persona-agent/contracts` types | Answer policy, answer API, answer reproducibility tests |
| `src/domain-error.ts` | Defines `DomainError` with code and optional cause. | None | Future policy modules |
| `src/evidence/observation-validator.ts` | Converts provider CandidateObservation objects into ObservationRecords only after numeric guard, quote validation, and domain/pattern checks pass. | Node `crypto`, `@persona-agent/contracts`, quote validator, numeric guard | API observation route, worker job, integration tests |
| `src/evidence/person-evidence-index.ts` | Builds PersonEvidenceIndex entries for support and counter EvidenceRefs with dedupe keys and binding status. | Node `crypto`, `@persona-agent/contracts` | Worker indexing job, integration tests |
| `src/evidence/quote-validator.ts` | Verifies message existence, window membership, and exact quote spans before creating EvidenceRef records with stable dedupe keys. | Node `crypto`, `@persona-agent/contracts` | Observation validator, quote tests |
| `src/evidence/support-summary.ts` | Calculates EvidenceSupportSummary counts and observed timestamp bounds from ObservationRecords and EvidenceRefs. | `@persona-agent/contracts` | Aggregators, dedupe tests |
| `src/evidence/window-builder.ts` | Builds deterministic overlapping EvidenceWindow records from canonical timeline messages, speaker bindings, and window policy. | Node `crypto`, `@persona-agent/contracts` | API route, worker job, window tests |
| `src/identity/binding-policy.ts` | Derives suggested speaker bindings, confirms user-selected binding actions, gates extraction on confirmed/unknown/ignored speakers, and converts corrections to canonical messages. | Node `crypto`, `@persona-agent/contracts` | API identity routes, import/binding integration tests, future evidence gate |
| `src/import/feishu-parser.ts` | Parses Feishu `.txt` transcript exports into v8 CanonicalInputMessage records, source spans, and reply-not-inferred warnings without semantic reply guessing. | Node `crypto`, `@persona-agent/contracts` | Source import API, import normalization worker, parser tests |
| `src/import/import-quality.ts` | Builds ImportQualityReport values for message count, speakers, warnings, unresolved replies, duplicate ids, ordering, and parse status. | `@persona-agent/contracts` types | Source import API, import normalization worker, UI tests |
| `src/import/jsonl-parser.ts` | Validates canonical JSONL line-by-line with v8 CanonicalInputMessage schema and reports rejected lines. | `@persona-agent/contracts` | Source import API, import normalization worker, JSONL parser tests |
| `src/import/source-import.ts` | Orchestrates Feishu/JSONL source normalization into SourceDocument, canonical messages, timeline, quality report, and suggested speaker bindings. | Node `crypto`, import parsers/builders, binding policy, `@persona-agent/contracts` | Source import API, worker job, integration tests |
| `src/import/timeline-builder.ts` | Builds deterministic CanonicalTimelineMessage records with stable internal ids, source spans, reply arrays, parser quality, and message type. | Node `crypto`, `@persona-agent/contracts` | Source import API, worker job, timeline tests |
| `src/index.ts` | Public export barrel for helpers, import/identity policies, evidence/aggregation/snapshot/versioning helpers, answer helpers, v8 policies, and Phase 0 status constant. | Local helpers and policies | API, worker, tests, future core imports |
| `src/policies/identity-policy.ts` | Validates that IdentityFact assertions have source-backed evidence refs and that speaker-binding confirmation metadata is not treated as fact evidence. | None | Identity contract tests, future identity critic |
| `src/policies/lifecycle-display-policy.ts` | Maps pattern lifecycle states to product-state labels, descriptions, and UI tones without probability-style wording. | `@persona-agent/contracts` types | Persona UI, lifecycle tests |
| `src/policies/numeric-content-guard.ts` | Provides the v8 numeric content guard policy and deterministic evaluator for non-evidence numbers, frequency claims, and stability claims. | None | Numeric guard tests, future schema/evidence critic |
| `src/result.ts` | Defines `Result`, `ok`, and `err` helpers for explicit success/error returns. | None | Future policy modules |
| `src/snapshot/persona-document.ts` | Assembles PersonaDocument read models from an explicit PersonaRepositoryCommit and matching PersonaSnapshot for repository-backed commit finalization. | `@persona-agent/contracts` | API persona routes, worker snapshot job, reproducibility tests |
| `src/snapshot/snapshot-builder.ts` | Builds commit-bound PersonaSnapshot records from aggregated profile seeds and rewrites nested snapshot/workspace/person metadata. | `@persona-agent/contracts` | Commit service, restore service, worker snapshot job, integration tests |
| `src/versioning/commit-manifest.ts` | Builds canonical JSON, commit hashes, commit ids, and snapshot ids for reproducible persona commits. | Node `crypto` | Commit service, versioning tests |
| `src/versioning/commit-service.ts` | Creates PersonaRepositoryCommit, PersonaSnapshot, and PersonaHead candidates with deterministic change summaries, reproducible hash inputs, no-change zero-count summaries, and all-or-nothing error returns. | `@persona-agent/contracts`, snapshot builder, commit manifest | API persona routes, worker snapshot job, integration tests |
| `src/versioning/restore-service.ts` | Creates a new restore commit from target snapshots while preserving current and target commit history. | `@persona-agent/contracts`, snapshot builder, commit service | API persona routes, restore tests |
| `tsconfig.json` | TypeScript project configuration for persona-core package. | Root TS config | Root `tsc -b` |

## Update Rule

When domain policies, helper types, dependencies, or consumers change, update
this README in the same change.
