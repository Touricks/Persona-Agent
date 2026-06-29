# packages/contracts

Status: v8 Phase 0 shell
Owner: Backend/Contracts/Data
Last Updated: 2026-06-28

## Purpose

Shared TypeScript and Zod contract surface for v8 Phase 0 through Phase 7. This
package owns canonical DTO schemas, ID formats, status enums, error envelopes,
queue names, queue payload schemas, deterministic job-id rules, provider trace
audit schemas, optional prompt promotion trace metadata, answer
request/response contracts, answer trace schemas, and workbench field-governance
readiness contracts before apps or other packages depend on them.

## Code Inventory

| File | Business Logic | Dependencies | Consumers |
| --- | --- | --- | --- |
| `package.json` | Defines package export map and typecheck script. | None beyond root install | Workspace package resolution |
| `src/index.ts` | Public barrel for shared contracts and v8 Phase 0 modules. | Shared contracts, v8 contracts | `apps/api`, `apps/worker`, tests, future web/core/db code |
| `src/shared/errors.ts` | Defines shared API error codes, including dependency, queue, persona head/document, invalid reference, conflict, and runtime readiness failures; recoverability values including `retry`; and error response schemas. | `zod` | API error and validation middleware, queue retry classification |
| `src/shared/ids.ts` | Defines branded ID prefixes including answer and trace ids, schemas, and UUID-based ID creation. | `zod`, Web Crypto | API logging, contracts, tests |
| `src/shared/statuses.ts` | Defines import, parse, merge, binding, lens, message, window, observation, lifecycle, commit, answer, queue, and queue_outbox status enums. | `zod` | Contracts, worker queue registration, outbox repositories, tests |
| `src/v8/api.ts` | Defines shared API success envelopes, P0 boundary responses, and route registry response contracts. | `zod`, shared IDs | API route registry, tests |
| `src/v8/env.ts` | Defines provider environment and provider availability result schemas with redacted endpoint/model/key diagnostics and typed unavailable reasons. | `zod` | Provider checker, API/worker/provider tasks |
| `src/v8/errors.ts` | Defines v8 foundation and persona commit runtime error-code schema. | `zod` | API, provider, and persona persistence boundary handling |
| `src/v8/evidence.ts` | Defines EvidenceWindow, CandidateObservation, EvidenceRef, ObservationRecord, PersonEvidenceIndex, evidence roles, quote status, discriminated PersonaPatternKey, and PRD v8 domain keys. | `zod`, shared IDs, source span contract | Provider contracts, evidence validators, API/worker/tests |
| `src/v8/evidence-api.ts` | Defines evidence-window build, provider output parse, provider trace create/read audit summaries, optional prompt promotion trace metadata, provider trace runtime/parse/audit statuses, and observation validation request/response contracts. | `zod`, API envelopes, evidence/source/identity/provider contracts | API evidence routes, web evidence and `/test` audit pages, contract tests, prompt promotion traceability tests |
| `src/v8/identity-api.ts` | Defines people, speaker binding, analysis lens, and correction canonical-message request/response contracts. | `zod`, API envelopes, identity/source/shared ID contracts | `apps/api/src/routes/identity.ts`, web binding page, contract tests |
| `src/v8/identity.ts` | Defines PersonEntity, SpeakerPersonBinding, and AnalysisLens contracts with analysis purpose and perspective/target/context/exclusion person sets. | `zod`, shared IDs/statuses, source timestamp contract | Identity API, binding policy, tests |
| `src/v8/import.ts` | Defines source import request/response contracts and ImportQualityReport schema. | `zod`, API envelopes, source/timeline and speaker binding contracts | `apps/api/src/routes/sources.ts`, web import page, contract tests |
| `src/v8/jobs.ts` | Defines P0 queue payload schemas mapped to canonical queue names, queue definitions, queue-specific retry/retention metadata, outbox publish and answer jobs, and deterministic job-id generation including observation-validation ids pinned to provider trace identity. | `zod`, shared IDs/statuses, evidence domain contracts | `apps/api`, `apps/worker`, tests, queue runtime |
| `src/v8/persona.ts` | Defines IdentityFact, CoreValuePattern, AggregatedPersonaPattern, five-domain persona profile/read-model shapes, PersonaSnapshot, PersonaRepositoryCommit manifests, PersonaHead, PersonaDocument, PersonaAnswer, AnswerTrace, and NumericContentGuardPolicy. | `zod`, shared IDs/statuses, evidence/provider contracts, source timestamp contract | Aggregators, snapshot/versioning services, persona and answer APIs, tests |
| `src/v8/persona-answer-api.ts` | Defines Persona-grounded answer request selectors by personId and optional personaCommitId plus response contracts with commit-pinned answer, trace, and optional provider trace data. | `zod`, API envelopes, persona/evidence contracts | `apps/api/src/routes/persona-answers.ts`, web answer page, contract tests |
| `src/v8/persona-api.ts` | Defines persona snapshot seed, persisted commit build responses with documents, PersonaDocument read selectors, restore selectors, and audit response contracts with optional commit history. | `zod`, shared IDs/statuses, API/persona/source contracts | API persona/audit routes, web persona/audit pages, contract tests |
| `src/v8/provider.ts` | Defines PRD v8 extraction statuses, provider trace runtime/parse/audit status enums, failure-state contracts, fixed-domain provider output schemas that only allow CandidateObservation under approved core/dialogue/decision/relationship/topic paths, and the strict Persona-grounded answer provider output parser. | `zod`, evidence contracts | Provider output parser, provider trace routes, worker extraction, answer provider parser, contract tests, AI request builder |
| `src/v8/source.ts` | Defines ISO timestamp, SourceDocument, CanonicalInputMessage, source span, and CanonicalTimelineMessage contracts. | `zod`, shared IDs/statuses | Import parsers, timeline builder, tests |
| `src/v8/versioning.ts` | Defines snapshot commit request and P0 boundary response contracts for commit workflow entry points. | `zod`, shared IDs/statuses, API boundary contract | Future commit API/worker routes, tests |
| `src/v8/workbench-api.ts` | Defines data-backed workbench readiness, field binding governance, version options, evidence trace, commit-run selector, and formal answer request subset contracts that keep `question` as the only formal free text field. | `zod`, shared IDs/statuses, API/evidence/provider/source/persona contracts | API workbench routes, formal web persona pages, workbench contract/integration/E2E tests |
| `tsconfig.json` | TypeScript project configuration for shared contracts. | Root TS config | Root `tsc -b` |

## Update Rule

When shared DTOs, status enums, queue names, error shapes, dependencies, or
consumers change, update this README in the same change.
