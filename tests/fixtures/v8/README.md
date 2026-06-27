# V8 Fixture Guide

These fixtures support the evidence-grounded persona memory roadmap. They are
test inputs only; final runtime UX, API, worker, and persistence chains must use
real imported source data, validated provider responses, and durable records.

## Import

- `import/feishu-reference.txt`: Representative Feishu transcript text for
  parser tests.
- `import/canonical-input.accepted.jsonl`: accepted JSONL records that should
  pass CanonicalInputMessage validation.
- `import/canonical-input.rejected.jsonl`: rejected JSONL records with an
  `expectedRejection` field for test expectations.

## Provider

- `provider/forbidden-fields.json`: CandidateObservation-like payloads that
  must fail provider contract validation because they include forbidden fields.

## Evidence

- `evidence/quote-validation.json`: canonical messages plus candidate evidence
  cases for valid quote, mismatched quote, missing message, and outside-window
  validation.

## Persona

- `persona/commit-answer-seed.json`: Minimal seed for snapshot commit and answer
  reproducibility tests. It includes a commit-pinned PersonaDocument and an
  AnswerTrace-like expectation.
