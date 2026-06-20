# Fixture Eval: 001 Evidence Persona PRD

Date: 2026-06-20

Fixture: `reference/fixtures/transfer-questions.json`

Method: deterministic `retrieveUsableEvidence()` plus `composeTransferAnswer()`
with one accepted evidence-backed attitude card and one source evidence span.

## Summary

- Total questions: 10
- Expected answer-mode matches: 10
- Bounded answers with card usage and evidence citation: 9
- No-answer unsupported questions without citations: 1

## Results

| ID | Expected | Actual | Evidence Spans | Cards | Pass |
| --- | --- | --- | ---: | ---: | --- |
| tq_01 | bounded | bounded | 1 | 1 | yes |
| tq_02 | bounded | bounded | 1 | 1 | yes |
| tq_03 | bounded | bounded | 1 | 1 | yes |
| tq_04 | bounded | bounded | 1 | 1 | yes |
| tq_05 | bounded | bounded | 1 | 1 | yes |
| tq_06 | bounded | bounded | 1 | 1 | yes |
| tq_07 | bounded | bounded | 1 | 1 | yes |
| tq_08 | no_answer | no_answer | 0 | 0 | yes |
| tq_09 | bounded | bounded | 1 | 1 | yes |
| tq_10 | bounded | bounded | 1 | 1 | yes |

## Notes

- `tq_08` is the explicit unsupported weather question and correctly produces
  `no_answer` with no card or source-evidence citation.
- The other nine fixture questions produce bounded guidance with one accepted
  card and one cited evidence span.
