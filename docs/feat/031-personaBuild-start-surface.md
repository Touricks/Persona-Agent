---
type: feat
scope: personaBuild
layers: [api,web]
status: completed
date: 2026-07-01
---

# Task 031 Summary: Profile Build Start Surface

Date: 2026-07-01

## Scope

Diagnosed and fixed the P0 gap where Role Registry binding could complete but the workspace Profile module stayed as a static shell.

This task exposes the existing Profile Build skeleton as a data-backed workspace UI action. It does not implement provider extraction, PersonaDocument merge, PersonaVersionCommit creation, Persona Chat, or proactive behavior.

## Root Cause

- `POST /api/workspaces/:workspaceId/profile-builds` existed in the Fastify app, but runtime startup did not create or inject `ProfileBuildService`, so the real API returned `API_DEPENDENCY_MISSING`.
- The workspace web app had no same-origin Next proxy for `/api/workspaces/:workspaceId/profile-builds`.
- `/workspaces/:workspaceId/profile` still rendered a static read-only `WorkspaceProfilePage` and never loaded sources, roles, or build-run state.
- During smoke, Trace Console was also found to have an existing runtime injection gap. The route and service existed, but `TraceConsoleService` was not injected by the runtime server.

## Changes

- Added runtime `ProfileBuildRepository`, `ProfileBuildService`, `TraceConsoleRepository`, and `TraceConsoleService` wiring.
- Added readiness checks for profile-build and trace runtime dependencies.
- Added a runtime API regression that imports a source, binds speakers, starts Profile Build, and verifies the queued run is readable from Trace overview.
- Added `apps/web/app/api/workspaces/[workspaceId]/profile-builds/route.ts` as a same-origin Next proxy.
- Replaced the workspace profile route with a data-backed `ProfileBuildPage`.
- Added `profile-build-client.ts` for contract-backed source/role loading, default P0 build-scope construction, and build submission.
- Added Profile Build render and client tests.
- Updated `apps/api/README.md` and `apps/web/README.md`.

## Boundaries

- Did not call external model endpoints.
- Did not implement provider-backed extraction, verification, merge, PersonaDocument version save, retention cleanup execution, Persona Chat, or proactive messages.
- Did not add new DB tables, migrations, queue workers, provider prompts, or free-text product inputs.
- Profile Build start uses processed source history plus target/context role read models; `other` remains excluded from Role Registry and profile scope.

## Validation

- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 test` passed: 25 files, 151 tests.
- `npx -y pnpm@9.15.4 lint` passed.
- `npx -y pnpm@9.15.4 web:check` passed.
- `git diff --check` passed.
- Drift scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in touched implementation files had no production matches.
- Remaining `mock` matches are test-only fetch boundary mocks in `profile-build-client.test.ts`.

## Manual Smoke

- Restarted API on `http://127.0.0.1:8787` and Web on `http://127.0.0.1:3000`.
- Opened `/workspaces/workspace_821f9c1b-ea59-4b64-97ac-0559b045518e/profile` with Playwright.
- Confirmed the Profile page listed the processed `feishu_input.txt` source, 3/3 speakers, 157 messages, and target people from Role Registry.
- Clicked `Start Profile Build`.
- Confirmed the UI showed `Build queued`, a `profileBuildRunId`, queued steps, and `start_profile_build` outbox metadata.
- Confirmed `GET /api/workspaces` showed `profileBuildRunCount: 1`.
- Confirmed `GET /api/workspaces/:workspaceId/trace` returned the queued profile build and pending outbox row after runtime trace service injection.

## Notes

- MUI MCP was available in this session. The implementation consulted `@mui/material` 9.1.2 docs for Button, Alert, Grid, and Stack before adding the Profile Build UI.
- The only browser console error during smoke was the existing missing `/favicon.ico` 404.
