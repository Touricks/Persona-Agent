# Test Directory Guide

The current test suite protects the v8 roadmap implementation through Phase 8
planning gates. It covers contracts, deterministic domain policies, API
boundaries, DB-backed import persistence, worker jobs, shared UI panels, and
browser flows while `specs/001-evidence-grounded-persona-memory/` tracks the
roadmap package. The local developer trace workspace tests cover
`specs/006-local-dev-trace-workspace/` as a sidecar debug feature. Prompt
migration governance tests cover `specs/007-prompt-surface-migration/` as a
provider-surface migration and traceability feature. Project workspace tests
cover `specs/008-workspace-parent-config/` as a `.person/` local debug
workspace feature.

## Test Areas

- `tests/unit/v8-contracts.test.ts`: DTO strictness, snapshot commit shape, and numeric guard policy.
- `tests/unit/v8-numeric-guard.test.ts`: Numeric guard behavior for non-evidence numbers, frequency claims, stability claims, quote-backed numbers, and system-computed counts.
- `tests/unit/import-feishu-parser.test.ts`: Feishu text fixture conversion to v8 canonical messages without semantic reply guessing.
- `tests/unit/import-jsonl-parser.test.ts`: Canonical JSONL accepted/rejected line validation.
- `tests/unit/canonical-timeline-ids.test.ts`: Stable canonical timeline ids, parser quality, and source span validation.
- `tests/unit/speaker-binding-policy.test.ts`: Suggested binding generation, extraction gating for unconfirmed speakers, confirmed binding actions, and correction-as-message conversion.
- `tests/unit/import-normalization-job.test.ts`: Import normalization worker job behavior through public queue payload contracts and real source normalization.
- `tests/unit/evidence-window-builder.test.ts`: Deterministic overlapping EvidenceWindow construction and unresolved speaker label preservation.
- `tests/unit/evidence-validation.test.ts`: Quote matching, source span, missing message, and window membership validation before EvidenceRef creation.
- `tests/unit/evidence-dedupe.test.ts`: Evidence dedupe and EvidenceSupportSummary calculation from ObservationRecords and EvidenceRefs.
- `tests/unit/core-profile-aggregation.test.ts`: CoreProfile activation, mixed, and needs-more-evidence lifecycle policy.
- `tests/unit/dialogue-decision-aggregation.test.ts`: DialogueProfile and DecisionProfile domain-boundary aggregation.
- `tests/unit/relationship-aggregation.test.ts`: Directed RelationshipMemory aggregation and CoreProfile contamination guard.
- `tests/unit/topic-aggregation.test.ts`: TopicMemory scope retention and global-promotion guard.
- `tests/unit/lifecycle-display-policy.test.ts`: Product-safe lifecycle labels that do not render lifecycle as probability or score.
- `tests/unit/window-extraction-provider.test.ts`: Responses API JSON-schema request shape, output text extraction, and provider output parsing.
- `tests/unit/prompt-migration-surface-inventory.test.ts`: Active provider surface enumeration and migration decision coverage.
- `tests/unit/prompt-migration-alias-boundary.test.ts`: Mutable external prompt alias rejection for production eligibility.
- `tests/unit/prompt-migration-decision-validation.test.ts`: Migration decision state, reject/revisit, promotion gate, and registry-drift validation.
- `tests/unit/prompt-migration-fixture-boundary.test.ts`: Synthetic/redacted/local-only/prohibited fixture handling for external prompt workspaces.
- `tests/unit/prompt-migration-candidate-validation.test.ts`: Prompt candidate lifecycle transition and external-reference validation.
- `tests/unit/persona-answer-policy.test.ts`: Direct, applied, bounded, and no_answer answer mode selection against commit-pinned evidence.
- `tests/unit/persona-answer-provider.test.ts`: Persona-grounded Responses API request shape, strict provider output parsing, and answer trace redaction.
- `tests/unit/evidence-worker-jobs.test.ts`: Evidence worker job functions for window build, extraction orchestration, validation, indexing, and aggregation.
- `tests/unit/persona-worker-jobs.test.ts`: Persona snapshot and document worker job functions through public job dependencies.
- `tests/unit/persona-commit-hash.test.ts`: Commit hash reproducibility when volatile timestamps differ.
- `tests/unit/answer-evaluation-job.test.ts`: Answer commit coverage evaluation against answer and trace commit ids.
- `tests/unit/persona-db-schema.test.ts`: Persona commit/read-model table names and persona repository registration.
- `tests/unit/answer-db-schema.test.ts`: PersonaAnswer, AnswerTrace, answer EvidenceGap table names, and answer repository registration.
- `tests/unit/runtime-foundation.test.ts`: API restart context, queue registration, and id prefixing.
- `tests/unit/provider-health-cli.test.ts`: provider availability checker behavior for missing active provider configuration.
- `tests/unit/foundation-phase2.test.ts`: Phase 2 foundation contracts, route registry, queue payloads, DB schema, and helpers.
- `tests/unit/local-trace-paths.test.ts`: Local trace workspace configuration parsing, absolute-path validation, and `.persona` directory preparation.
- `tests/unit/local-trace-redaction.test.ts`: Recursive credential redaction for locally persisted trace payloads.
- `tests/unit/project-workspace-config.test.ts`: Project workspace env/default resolution, repository-root relative paths, absolute paths, and empty-value rejection.
- `tests/unit/project-workspace-paths.test.ts`: `.person` directory preparation and invalid configured path rejection.
- `tests/unit/project-workspace-manifest.test.ts`: Compatible manifest reuse plus malformed and incompatible `.person` state rejection.
- `tests/unit/project-workspace-redaction.test.ts`: Recursive credential redaction for locally persisted `.person` project documents.
- `tests/unit/dialogue-snapshot-writer.test.ts`: Local dialogue snapshot manifest, submitted source copy, canonical-message JSONL, and rejected-import snapshot behavior.
- `tests/unit/web-workspace-state.test.ts`: Web product workspace default, localStorage key, and `ws_...` validation helper.
- `tests/contract/v8-source.contract.test.ts`: ISO timestamp, SourceDocument, CanonicalInputMessage, and CanonicalTimelineMessage source span contracts.
- `tests/contract/v8-identity.contract.test.ts`: PersonEntity, SpeakerPersonBinding, AnalysisLens, and IdentityFact evidence policy boundaries.
- `tests/contract/v8-provider.contract.test.ts`: CandidateObservation forbidden-field rejection and fixed-domain provider output schema paths.
- `tests/contract/provider-output.contract.test.ts`: PRD v8 extraction status set, fixed provider schema paths for all five domains, and contracts-owned Persona-grounded answer provider parser coverage.
- `tests/contract/provider-surface-registry.contract.test.ts`: Provider surface prompt/schema registry coverage, strict provider-facing JSON schemas, five-part prompt artifacts, prompt compiler isolation, public lookup helpers, and package-boundary checks for `@persona-agent/provider-surface`.
- `tests/contract/prompt-migration-governance.contract.test.ts`: Prompt migration decision, promotion, traceability shape validation, and secret/raw-text rejection.
- `tests/contract/prompt-migration-decision-coverage.contract.test.ts`: One migration decision record per active provider surface.
- `tests/contract/prompt-promotion-record.contract.test.ts`: Prompt promotion completeness, immutable external reference, quality-gate, and rollback rules.
- `tests/contract/prompt-traceability-manifest.contract.test.ts`: Prompt replay metadata, trace field, and immutable external reference rules.
- `tests/contract/local-trace-file-contract.test.ts`: Local trace JSONL record shape, existing provider provenance identifiers, credential redaction, and no standalone local trace schema version.
- `tests/contract/project-workspace-file-contract.test.ts`: Custom/default `.person` directory behavior, manifest shape, project document JSON shape, path-safe document ids, and secret exclusion.
- `tests/contract/project-workspace-readiness.contract.test.ts`: API readiness diagnostics for `dependencies.projectWorkspace`.
- `tests/contract/v8-snapshot-commit.contract.test.ts`: PersonaRepositoryCommit manifest, PersonaHead optional active commit, PersonaSnapshot, and PersonaDocument boundaries.
- `tests/contract/import-api.contract.test.ts`: Source import API contract for Feishu input, canonical timeline, import quality report, and suggested speaker bindings.
- `tests/contract/identity-api.contract.test.ts`: People, speaker binding, analysis lens, and correction canonical-message API contracts.
- `tests/contract/evidence-api.contract.test.ts`: Evidence-window build, provider-output parse, provider-trace redaction, and observation-validation API contracts.
- `tests/contract/persona-api.contract.test.ts`: Persona commit, document, restore, audit, and stable missing-read error API contracts.
- `tests/contract/persona-read-model.contract.test.ts`: PersonaDocument and restore selector request contracts.
- `tests/contract/persona-commit-runtime.contract.test.ts`: Persona commit build runtime request contract coverage.
- `tests/contract/persona-audit.contract.test.ts`: Persona commit audit response redaction and manifest contract coverage.
- `tests/contract/persona-answer.contract.test.ts`: PersonaAnswer, AnswerTrace, and persisted answer selector contracts.
- `tests/contract/p0-boundary-response.contract.test.ts`: Persona Answer API success envelope and P0 boundary response shape through a persisted PersonaDocument selector.
- `tests/integration/import-binding-flow.test.ts`: Source import and binding flow from Feishu text through quality report, suggested bindings, and extraction gate.
- `tests/integration/db-import-foundation.test.ts`: Postgres ping, core import migration smoke, DB-backed source import persistence/readback, duplicate import idempotency, queue outbox row creation, and unavailable DB error mapping.
- `tests/integration/evidence-records.test.ts`: CandidateObservation to ObservationRecord, EvidenceRef, and PersonEvidenceIndex flow.
- `tests/integration/provider-trace.test.ts`: Provider trace redaction and storage-row shape.
- `tests/integration/local-trace-runtime.integration.test.ts`: Enabled and disabled local trace runtime behavior through real API/import/provider interfaces with repository `tmp/` workspaces.
- `tests/integration/project-workspace-runtime.integration.test.ts`: API/worker project workspace env resolution, multiple `.person` document writes, and separation from `.persona` trace output.
- `tests/integration/provider-extraction-worker.test.ts`: BullMQ-backed provider extraction worker behavior, DB ProviderTrace persistence, and optional local model-call trace side effects.
- `tests/integration/persona-commit-migration.test.ts`: Persona commit/read-model table and index migration smoke coverage.
- `tests/integration/persona-commit-atomicity.test.ts`: Atomic commit behavior, persisted documents, and PersonaHead stability when document coverage is incomplete.
- `tests/integration/persona-commit-monotonicity.test.ts`: Monotonic commit number behavior from persisted head state.
- `tests/integration/persona-document-read.test.ts`: PersonaDocument reproducibility from persisted explicit commit reads and active-head resolution.
- `tests/integration/persona-restore.test.ts`: Restore commit creation without mutating historical commits plus missing/cross-workspace target rejection.
- `tests/integration/persona-no-change-commit.test.ts`: Explicit no-change commit persistence and auditability.
- `tests/integration/persona-commit-history.test.ts`: Ordered commit history listing with manifests and snapshot refs.
- `tests/integration/persona-correction-commit.test.ts`: Correction-as-canonical-message flow into a new user correction commit.
- `tests/integration/persona-answer-reproducibility.test.ts`: Persona Answer and AnswerTrace reproducibility for a fixed persona commit after head movement.
- `tests/integration/prompt-migration-no-production-drift.test.ts`: Candidate experiment records validate without mutating production provider-surface registry entries.
- `tests/integration/prompt-promotion-traceability.test.ts`: Provider trace metadata carries prompt promotion identity while preserving credential redaction.
- `tests/e2e/import-quality.spec.ts`: Browser-level Import Quality page test against the real local API route.
- `tests/e2e/home-workspace.spec.ts`: Browser-level home page workspace selector persistence into downstream workflow pages.
- `tests/e2e/binding-lens.spec.ts`: Browser-level Binding and Analysis Lens page test against the real local API routes.
- `tests/e2e/evidence-audit.spec.ts`: Browser-level `/test/evidence` audit flow for windows, provider output parsing, and observation validation.
- `tests/e2e/persona-profile-evidence.spec.ts`: Browser-level Persona Profile and Evidence Drawer flow against the real local API routes.
- `tests/e2e/version-history.spec.ts`: Browser-level Version History and Restore flow against the real local API routes.
- `tests/e2e/test-audit.spec.ts`: Browser-level `/test` audit metadata flow against the real local API route.
- `tests/e2e/persona-answer.spec.ts`: Browser-level Persona Answer page test against the real local API no-evidence boundary path.
- `tests/helpers/evidence-worker.ts`: Shared worker job evidence fixtures.
- `tests/helpers/v8.ts`: Shared v8 test workspace and fixture path helper.
- `tests/fixtures/v8/`: PRD-aligned fixtures for import, provider, evidence, commit, and answer gates.
- `tests/e2e/` starts API and web through Playwright webServer entries and does not intercept route responses.

## TDD Notes

Add failing behavior tests before rebuilding each v8 slice. Prefer shared
contract tests before API, worker, DB, or UI code consumes a shape.

## Provider Surface Registry Validation

Run these targeted checks when changing provider prompts, provider-facing JSON
schemas, registry metadata, or provider request builders:

```bash
./node_modules/.bin/vitest run tests/contract/provider-surface-registry.contract.test.ts --passWithNoTests
./node_modules/.bin/vitest run tests/unit/window-extraction-provider.test.ts tests/unit/persona-answer-provider.test.ts --passWithNoTests
./node_modules/.bin/vitest run tests/contract/provider-output-forbidden-fields.contract.test.ts tests/contract/provider-output.contract.test.ts --passWithNoTests
```
