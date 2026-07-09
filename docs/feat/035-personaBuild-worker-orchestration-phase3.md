---
type: feat
scope: personaBuild
layers: [worker]
status: completed
date: 2026-07-01
---

# Task 035 Summary: Profile Build Worker Orchestration Phase 3

Date: 2026-07-01

## Scope

Implemented Phase 3 only: Profile Build worker orchestration and queue wiring for automatic extraction and backend verification.

The run now advances from `start_profile_build` to provider-backed `extract_profile_patch` and backend-owned `verify_candidate_signals`, then leaves `merge_profile_patch` queued with a Phase 4 pending reason.

## Queue Decision

Phase 3 intentionally consolidates orchestration in the existing `profile-build` queue.

Reason: the existing `runProfileExtraction()` service is run-scoped and prepares the full build scope in one provider request, while the existing `profile-extraction` queue payload is target/section/chunk-scoped. Starting a dedicated extraction worker in this phase would either duplicate provider calls or pretend chunk-level extraction exists. The `profile-extraction` contract remains valid for a later chunked extraction phase.

## Changes

- Updated `handleProfileBuildTask()` to parse `start_profile_build` through the queue contract and orchestrate start, extraction, verification, and merge-pending marking.
- Injected the real `ResponsesProfileExtractionProvider` into the local dev worker for Profile Build jobs.
- Kept `profile-build` and `chat-transcript-import` as the only started worker queues in Phase 3.
- Added idempotent skip behavior: if `verify_candidate_signals` already succeeded, duplicate `start_profile_build` delivery skips provider extraction and only reasserts merge pending state.
- Normalized worker `TEXT_BASE_URL` the same way as `docs/reference/responseAPI_example`: a trailing `/responses` is stripped before appending `/responses`.
- Added repository helpers to read a single Profile Build step and mark `merge_profile_patch` queued with a Phase 4 pending reason.
- Added `verify_candidate_signals` to the Profile Build workflow toolcall skeleton.
- Updated worker and DB module READMEs.

## Boundaries

- Did not implement full merge policy.
- Did not save PersonaDocument.
- Did not move PersonaHead.
- Did not run retention cleanup.
- Did not implement Profile Preview.
- Did not implement Persona Chat or proactive messages.
- Did not create `/test`.
- Did not treat provider output as product truth; parsed signals still pass through the backend verifier.

## Validation

- `npx -y pnpm@9.15.4 local:provider:check` passed with HTTP 200 and provider status `completed`.
- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 test` passed: 27 files, 171 tests.
- `npx -y pnpm@9.15.4 lint` passed.
- `git diff --check` passed.

## Test Coverage

- Queue contracts parse `extract_profile_patch` payloads.
- Profile Build handler orchestrates extraction and verification using real repository state and a test-only external provider boundary fake.
- Duplicate handler delivery is idempotent after verification succeeds.
- Provider schema rejection records a rejected extraction trace and writes no PersonaDocument rows.
- Retryable provider failure is classified as `retryable_provider` and persisted as a retryable worker run failure.
- Merge step remains queued and is not marked succeeded before Phase 4.

## Drift Scan Notes

- `TODO|FIXME|stub|placeholder|mock|fake|dummy` scan over implementation areas found no production fake/mock provider path.
- `placeholder` remains only in the intentional Profile Preview placeholder route.
- `fake` and `mock` matches are in tests only and mock true external boundaries such as provider and fetch.

## Remaining Gaps For Phase 4

- No deterministic merge policy is implemented.
- No PersonaDocument version save is called from the worker chain.
- No active head movement occurs.
- No retention cleanup execution occurs.
- The dedicated `profile-extraction`, `profile-merge`, and `persona-version` queues remain available contracts but are not started by the Phase 3 local worker.
