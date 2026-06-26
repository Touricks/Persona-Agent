# Test Directory Guide

The current test suite is reduced to v8 Phase 0 gates. It protects the restart
shell and the first shared contracts while `specs/001-evidence-grounded-persona-memory/`
tracks the new roadmap planning package.

## Test Areas

- `tests/unit/v8-contracts.test.ts`: DTO strictness, snapshot commit shape, and numeric guard policy.
- `tests/unit/runtime-foundation.test.ts`: API restart context, queue registration, and id prefixing.
- `tests/contract/`, `tests/integration/`, and `tests/e2e/` are placeholders for the next Spec Kit package.

## TDD Notes

Add failing behavior tests before rebuilding each v8 slice. Prefer shared
contract tests before API, worker, DB, or UI code consumes a shape.
