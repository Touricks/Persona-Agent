# Test Directory Guide

This feature uses behavior-focused tests that exercise public interfaces and the
runtime contracts described in `specs/001-evidence-persona-prd/`.

## Test Areas

- `tests/contract/`: Zod contract and API/job payload behavior.
- `tests/integration/`: API, repository, worker, and workflow integration checks.
- `tests/unit/`: Deterministic persona-core policy and parser behavior.
- `tests/e2e/`: Playwright browser flows for MUI workflow surfaces.
- `tests/utils/`: Shared fixture and API helpers introduced by foundational tasks.

## TDD Notes

Add one failing behavior test before the implementation it protects. Prefer
observable behavior over internal call order, and mock only external boundaries
such as providers, time, file system, or network services.
