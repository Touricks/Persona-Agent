---
type: fix
scope: personaBuild
layers: [web,worker,infra]
status: completed
date: 2026-07-01
---

# Task 038 Summary: Profile Build Trace Diagnosis Fix

Date: 2026-07-01

## Scope

- Diagnosed the Profile Build page error shown after `Start Profile Build`.
- Fixed trace proxy error handling, Trace Console worker status mapping, local restart readiness parsing, and long-document provider extraction parameters.
- Did not change role binding, deterministic verification, merge policy, PersonaDocument editing, Persona Chat, or proactive behavior.

## Root Cause

- `POST /api/workspaces/:workspaceId/profile-builds` created build runs successfully.
- The visible `PROFILE_BUILD_API_ERROR` came from the same-origin Profile Build trace proxy after it parsed an older upstream trace detail shape that lacked `candidateDetail` and `mergeSummary`.
- The proxy threw an untyped Next 500 instead of returning a structured error envelope.
- Trace Console overview also failed once `worker_runs` existed because durable statuses such as `started`, `retryable_failed`, and `final_failed` were not normalized into the public trace enum.
- Provider-backed extraction for the 157-message source was also too constrained: 2048/8192 output tokens and a 60/180 second timeout produced `incomplete` or local abort failures.

## Changes

- `apps/web/src/import/import-api-proxy.ts` now returns structured `UPSTREAM_RESPONSE_PARSE_ERROR` responses when successful upstream JSON cannot be transformed to the current web contract.
- `packages/db/src/trace-console-repository.ts` maps durable worker run statuses to public Trace Console statuses.
- `packages/local-dev/src/local-dev.ts` parses worker readiness from pnpm banner plus pretty-printed JSON output.
- `apps/worker/src/profile-extraction-service.ts` raises Profile Build extraction output budget to 32768 tokens.
- `apps/worker/src/profile-extraction-provider.ts` raises the default provider timeout to 300 seconds and supports `TEXT_TIMEOUT_MS`.
- Module READMEs and regression tests were updated for the changed behavior.

## Verification

- Provider check returned HTTP 200 with completed status.
- Local restart now exits successfully and starts API, Web, and Worker.
- Same-origin Profile Build trace detail returns `candidateDetail`, `mergeSummary`, seven step views, and five domain progress rows.
- Real provider smoke run `profile_build_run_b6a3bf97-b5e8-4f4d-a9b4-68e9e5be7f77` completed with extraction, verification, merge, version save, retention cleanup, and write trace succeeded.
- The completed smoke produced five recorded domain progress areas and two version commits.

## Commands

- `npx -y pnpm@9.15.4 local:provider:check`
- `npx -y pnpm@9.15.4 local:test:restart`
- `npx -y pnpm@9.15.4 exec vitest run apps/web/src/profile/profile-build-trace-proxy.test.ts`
- `npx -y pnpm@9.15.4 exec vitest run packages/db/src/trace-console-repository.test.ts`
- `npx -y pnpm@9.15.4 exec vitest run packages/local-dev/src/local-dev.test.ts`
- `npx -y pnpm@9.15.4 exec vitest run apps/worker/src/queue-runtime.test.ts`
- `npx -y pnpm@9.15.4 typecheck`
- `npx -y pnpm@9.15.4 lint`
- `npx -y pnpm@9.15.4 test`
- `git diff --check`

## Remaining Risks

- Historical failed/running worker run rows remain in local trace history from interrupted pre-fix runs; new queue readiness is clean with no active jobs.
- Long Profile Build calls now have a larger token and timeout budget, but future production work should still split extraction by chunk/section instead of relying on one large provider request.
