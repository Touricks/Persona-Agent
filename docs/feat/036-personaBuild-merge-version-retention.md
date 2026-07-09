---
type: feat
scope: personaBuild
layers: [worker,db]
status: completed
date: 2026-07-01
---

# Task 036 Summary: Profile Build Merge Version Retention

Date: 2026-07-01

## Scope

- Implemented Phase 4 only: deterministic merge from verified backend-owned observations, PersonaVersion save, retention cleanup, and final trace writing.
- Did not implement Profile Preview dashboard, Persona Chat, proactive messages, external prompt changes, or `/test` routes.

## Summary

- `profile-build` worker now advances after verification into deterministic merge, version save/no-delta, retention cleanup, and `write_trace`.
- Merge reads accepted `observation_records` and evidence refs through `ProfileBuildRepository`; provider output never writes PersonaDocument directly.
- Successful delta runs call existing `savePersonaVersion()` transaction to create `persona_version_commits`, `persona_documents`, `persona_profile_blocks`, `persona_heads`, and `persona_head_move_audits`.
- No-delta runs finish as `completed_no_delta` and skip commit creation.
- Retention cleanup runs only after completed/completed_no_delta state and keeps PersonaDocument/version history readable after source discard.

## Files Changed

- `apps/worker/src/profile-merge-service.ts`: new deterministic merge/version/retention/final-trace service.
- `apps/worker/src/profile-build-handler.ts`: calls Phase 4 service after verification and skips duplicate delivery after `write_trace`.
- `packages/db/src/profile-build-repository.ts`: adds merge input reads, merge success/no-delta trace updates, final trace summary update, and richer save trace summaries.
- `packages/db/src/trace-console-repository.ts`: returns merge summary, retention result, and run-scoped version/head rows.
- `packages/contracts/src/trace-console.ts`: adds `mergeSummary` and optional `retentionResult` to Profile Build detail.
- `apps/worker/src/queue-runtime.test.ts` and `packages/db/src/trace-console-repository.test.ts`: cover Phase 4 orchestration, no-delta, retention, and run-scoped trace reads.

## Validation

- Provider preflight: `npx -y pnpm@9.15.4 local:provider:check` returned HTTP 200, status completed.
- Focused checks passed:
  - `npx -y pnpm@9.15.4 typecheck`
  - `npx -y pnpm@9.15.4 worker:check`
  - `npx -y pnpm@9.15.4 db:check`
  - `npx -y pnpm@9.15.4 contracts:check`
  - `npx -y pnpm@9.15.4 api:check`
  - `npx -y pnpm@9.15.4 web:check`

## Remaining Boundaries

- Merge policy is deterministic and conservative; it does not implement advanced conflict resolution or LLM merge.
- Profile Preview dashboard is still out of scope.
- Persona Chat and proactive messaging remain untouched.
