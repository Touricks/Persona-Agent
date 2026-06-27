# Phase 4 US2 Alignment Review

Date: 2026-06-27

Scope: T044-T069, Import Sources And Bind People.

## PRD Alignment

- Feishu `.txt` input is converted to v8 `CanonicalInputMessage` before downstream consumption. The parser reads the Feishu reference format from `docs/reference/input_example/feishu_input.txt`, derives timestamps from the source header and message offsets, preserves source spans, and does not infer reply edges semantically.
- JSONL input is validated line-by-line with the v8 `CanonicalInputMessage` schema. The accepted fixture now uses `reply_to: string[]`, matching `docs/prd/PRD_v8.md`.
- Canonical timeline generation is speaker-neutral and deterministic for a fixed source document id plus source message id. It carries source span, reply arrays, parser quality, and message type into `CanonicalTimelineMessage`.
- Import Quality reports expose message count, speaker count, warning count, unresolved reply count, invalid line count, duplicate source message ids, ordering status, and speaker summaries for the Import Quality UI.
- Speaker labels only become suggested `SpeakerPersonBinding` candidates. They are not automatically confirmed. Extraction is blocked until every source speaker is confirmed by user action as bound, unknown, or ignored.
- User corrections are represented as canonical conversation messages before they can affect downstream memory, preserving the PRD correction-as-conversation rule.
- `AnalysisLens` creation uses the v8 purpose/perspective/target/context/excluded shape and does not mutate `PersonEntity` identity.
- API and UI flows call the same contract-backed normalization and identity policies; no hardcoded result data or in-memory happy path is used in the browser tests.

## Implementation Boundary

- This phase implements import, identity binding, analysis lens, correction message, API, worker job normalization, and MUI UI surfaces.
- It does not implement EvidenceWindow generation, provider extraction, evidence validation, aggregation, snapshot commits, persona profile, evidence drawer, or answer generation.
- DB work in this phase defines Drizzle/Postgres schema and repository boundaries. Runtime persistence client wiring remains outside this slice and is not replaced by an in-memory repository.

## Validation Notes

- `pnpm validate:phase1` passed.
- `pnpm check:provider` returned provider-healthy against the active environment.
- `pnpm typecheck` passed.
- `pnpm test` passed with 17 test files and 34 tests.
- `pnpm test:e2e` passed with 2 Chromium Playwright tests against the real local API and web servers.
- `pnpm lint` passed.
- `git diff --check` passed.
- Source scans found no `TODO`, `FIXME`, `stub`, `placeholder`, `mock`, `fake`, or `dummy` markers in implementation source.
- Legacy-topic scan only found MBTI references in PRD/Appendix non-goal or later experimental-view text and existing phase notes.
