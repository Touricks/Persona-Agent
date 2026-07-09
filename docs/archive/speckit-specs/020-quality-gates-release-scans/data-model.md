# Data Model: Quality Gates and Release Scans

## QualityGateEvidence

- `command`: exact command executed.
- `result`: `passed`, `warning`, or `blocked`.
- `summary`: concise command output summary.
- `classification`: interpretation of residual matches or warnings.

## ReleaseScanClassifications

- `allowed_test_boundary`: test-only external provider fake or similar system-boundary test double.
- `allowed_documented_removal`: deprecated DTO or `/test` term appears only in docs, summaries, or explicit absence tests.
- `allowed_runtime_owner`: BullMQ construction appears only in worker runtime/task-client files.
- `release_blocker`: implementation match that violates a Task 20 quality gate.

## Persistence

No product schema or durable runtime table is added by this slice. Evidence is recorded in `docs/logs/task_summary/020-quality-gates-release-scans.md`.
