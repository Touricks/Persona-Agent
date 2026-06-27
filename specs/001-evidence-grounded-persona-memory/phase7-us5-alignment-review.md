# Phase 7 US5 Alignment Review

Date: 2026-06-27

## Scope

Completed `T136` through `T151` for Persona-grounded Answer. This phase adds
commit-pinned answer contracts, deterministic answer planning, retrieval record
construction, provider request/trace helpers, API boundary responses, evaluation
coverage checks, and MUI answer UI surfaces.

## PRD Anchors Checked

- `PRD_v8.md` P0-24: Persona-grounded Answer must use an explicit
  `personaCommitId` and output `direct`, `applied`, `bounded`, or `no_answer`.
- `PRD_v8.md` workflow steps 23-24: answers retrieve fixed commit context,
  include EvidenceGap boundaries, and record answer trace.
- `PRD_v8.md` sections 8.24, 8.28, and 8.29: `EvidenceGap`,
  `PersonaDocument`, `PersonaAnswer`, and `AnswerTrace`.
- `PRD_v8.md` section 11.3 Answer Critic: answer must pin commit, avoid
  probability translation of lifecycle, and choose bounded/no_answer when
  evidence is insufficient.
- `PRD_v8.md` section 16.8: answer cannot directly consume
  `CandidateObservation`, transfer inference must write boundary notes, and
  ordinary answer queries do not update long-term memory.
- `PRD_v8.md` quality metrics: Answer Commit Coverage, Unsupported Answer
  Claim Rate, and Answer Boundedness Rate.

## Alignment Results

| Area | Result | Evidence |
| --- | --- | --- |
| Answer contracts | Aligned for P0 boundary DTOs. `PersonaAnswer` stores `traceId`, `generatedAt`, answer mode, and `personaCommitId`; `AnswerTrace` stores retrieval ids, evidence gaps, boundary notes, and policy version. | `tests/contract/persona-answer.contract.test.ts`, `packages/contracts/src/v8/persona.ts`, `packages/contracts/src/v8/persona-answer-api.ts` |
| Answer mode policy | Aligned for direct, applied, bounded, and no_answer selection. No-evidence answers are no_answer; evidence gaps force bounded; applied mode can be requested or inferred from the question. | `tests/unit/persona-answer-policy.test.ts`, `packages/persona-core/src/answer/answer-policy.ts` |
| Commit pinning and reproducibility | Aligned for deterministic record construction. Trace ids are derived from commit, question, policy, mode, retrieval ids, and gap ids; moving head does not change old answer traces. | `tests/integration/persona-answer-reproducibility.test.ts`, `packages/persona-core/src/answer/answer-records.ts` |
| CandidateObservation boundary | Aligned. Answer retrieval consumes `PersonaDocument` read-model evidence ids and gaps, not provider `CandidateObservation` objects. | `packages/persona-core/src/answer/evidence-retrieval.ts`, `tests/integration/persona-answer-reproducibility.test.ts` |
| Provider-backed answers | Aligned for configured external provider use. Evidence-backed API calls build a Responses JSON-schema request, parse strict output, and save redacted provider trace data. | `packages/ai/src/v8/persona-answer.ts`, `apps/api/src/routes/persona-answers.ts`, `tests/unit/persona-answer-provider.test.ts` |
| P0 boundary responses | Aligned. The API returns a schema-validated no_answer result without provider evidence and returns explicit `provider_failed` when an evidence-backed answer needs an unavailable provider. | `tests/contract/p0-boundary-response.contract.test.ts`, `apps/api/src/routes/persona-answers.ts` |
| Answer evaluation | Aligned for commit coverage metric. The evaluation job checks every answer has a pinned commit and matching trace commit. | `tests/unit/answer-evaluation-job.test.ts`, `apps/worker/src/jobs/evaluation.ts` |
| Answer UI | Aligned for Phase 7 UX. The page uses MUI controls for workspace, commit selection, PersonaDocument JSON input, question input, requested mode, loading/error states, and trace display. | `tests/e2e/persona-answer.spec.ts`, `apps/web/app/persona/[personId]/answer/page.tsx`, `packages/ui/src/v8/persona-answer.tsx` |
| Module inventories | Aligned. Impacted app and package README inventories include the answer files, dependencies, and consumers added in this phase. | `apps/api/README.md`, `apps/worker/README.md`, `apps/web/README.md`, `packages/ai/README.md`, `packages/db/README.md`, `packages/persona-core/README.md`, `packages/ui/README.md` |

## Boundary Notes

- The Phase 7 retrieval implementation is a conservative minimum: it retrieves
  evidence-backed identity facts and commit evidence gaps from the supplied
  `PersonaDocument`. Full five-domain ranking, semantic retrieval, and stored
  retrieval audit tables are later hardening work.
- DB persistence is still boundary-level. Drizzle answer tables and
  `AnswerRepository` interfaces exist, but runtime DB client and transaction
  wiring remain future persistence work.
- API answer routes are DTO-driven. Callers submit the `PersonaDocument` and
  receive schema-validated answer/trace results. They do not embed sample
  answer data and do not use internal module substitution.
- The final UX chain does not rely on local sample responses. The E2E test uses
  the no-evidence `no_answer` path so browser regression does not depend on an
  external provider call; evidence-backed API behavior requires configured
  provider health.
- Ordinary answer queries do not write long-term memory. Corrections and
  supplemental evidence must still enter through the canonical ingestion path.

## Validation

- `pnpm check:provider`: provider-healthy.
- `pnpm typecheck`: passed.
- `pnpm test`: 45 files / 69 tests passed.
- `pnpm lint`: passed after removing an unused `integer` import from the answer
  schema file.
- `pnpm test:e2e`: 7 Chromium tests passed.
- `git diff --check`: passed.
- Source scan for `todo|fixme|stub|placeholder|mock|fake|dummy` in TypeScript
  implementation files under `apps/` and `packages/`: no matches.
- Source scan for direct `docs/` or `specs/001` references in TypeScript
  implementation files under `apps/` and `packages/`: only the Next.js
  generated `next-env.d.ts` documentation comment.
- Legacy-topic scan excluding ignored `docs/self-use/` only hits PRD non-goals,
  Appendix experimental-view text, and existing phase notes.

## Required Follow-Up Before Final Release

- Wire `AnswerRepository.savePersonaAnswer()` to Postgres and connect the API
  route to persisted answer/trace reads.
- Expand answer retrieval from identity facts to all five PersonaDocument
  domains while preserving evidence boundaries and gap reporting.
- Add answer trace visibility to `/test` audit once persisted trace reads are
  available.
- Add provider-backed API/E2E coverage that runs only when the configured
  provider health gate is available.
