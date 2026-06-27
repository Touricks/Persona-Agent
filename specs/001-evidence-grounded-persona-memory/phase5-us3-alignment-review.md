# Phase 5 / User Story 3 Alignment Review

Date: 2026-06-27

## Scope

Completed `T070` through `T108` for extracting, validating, indexing, and
aggregating evidence in the v8 implementation.

## PRD Alignment

- EvidenceWindow is deterministic, overlapping, and treated as a local context
  container rather than a semantic event truth. Window ids and overlap group ids
  are stable for the same timeline and policy.
- Provider output contracts now use the v8 `ExtractionStatus` set and strict
  fixed schema paths for core, dialogue, decision, relationship, and topic.
- CandidateObservation remains a provider proposal only. It cannot carry system
  fields such as subject person, domain, confidence, stability, time scope, or
  generated ids.
- EvidenceRef is created only after server-side message existence, window
  membership, quote match, source span, and dedupe-key validation.
- ObservationRecord is system-created after validation and includes injected
  person, source, domain, pattern key, window, scope, and observed timestamps.
- PersonEvidenceIndex records support/counter roles, binding status, scope,
  domain key, window, and dedupe key for validated records.
- EvidenceSupportSummary is computed from EvidenceRefs and ObservationRecords;
  no provider confidence or probability is persisted.
- CoreProfile aggregation is conservative: single evidence groups stay
  `needs_more_evidence`, two independent support groups can become `active`,
  and counter evidence produces `mixed`.
- Dialogue and Decision aggregators only consume their own domains.
- RelationshipMemory preserves owner to counterpart direction and does not
  support counterpart CoreProfile claims.
- TopicMemory keeps person plus topic scope and does not promote topic
  observations to global CoreProfile or DecisionProfile patterns.
- Responses API provider wrapper follows the project reference contract:
  `/responses`, `store: true`, `stream: false`, JSON schema format, and output
  text extraction from response content.
- Provider trace creation redacts sensitive request fields before API/storage
  handoff.
- Evidence audit UI uses MUI components and calls real local API routes.

## Boundaries

- Runtime DB client wiring is still intentionally absent; Phase 5 adds Drizzle
  tables and repository interfaces, while API routes remain stateless audit
  transforms until persistence implementation tasks.
- Provider-backed E2E is not added in this phase. Provider availability was
  checked before editing provider-backed code, and worker orchestration accepts
  an explicit provider dependency.
- No final UX/API/worker path depends on hardcoded provider responses. Tests
  inject only the external provider boundary.

## Validation

- `pnpm check:provider`: provider-healthy.
- `pnpm typecheck`: passed.
- `pnpm test`: 30 files / 49 tests passed.
- `pnpm lint`: passed.
- `pnpm test:e2e`: 3 Chromium tests passed.
- Source scan for `todo|fixme|stub|placeholder|mock|fake|dummy` in `apps/` and
  `packages/`: no matches.
- Legacy-topic scan excluding ignored `docs/self-use/` only hits PRD non-goals,
  Appendix P1 experimental text, and existing phase notes.
