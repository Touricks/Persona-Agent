---
type: feat
scope: personaBuild
layers: [web]
status: completed
date: 2026-07-01
---

# Task 033 Summary: Profile Build Explainability Phase 1

Date: 2026-07-01

## Scope

Implemented Phase 1 of Profile Build explainability, route split, and persisted run polling.

This task keeps Profile Build honest about current runtime behavior: it explains the seven logical steps, shows persisted Trace Console run state, and renders five-domain progress placeholders without inventing extraction or merge results.

## Changes

- Added `/workspaces/:workspaceId/profile/build` for Profile Build workflow state and run explainability.
- Added `/workspaces/:workspaceId/profile/preview` as an empty placeholder that says Preview will appear after a successful PersonaDocument version exists.
- Kept `/workspaces/:workspaceId/profile` as a compatibility index that links to Build and Preview.
- Updated workspace navigation to show Profile Build and Profile Preview as separate entries.
- Added a same-origin Next proxy for `GET /api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId`.
- Reused the existing Fastify Trace Console profile-build detail route; no duplicate Fastify route was added.
- Added contract metadata for the seven Profile Build steps and five PersonaDocument domains.
- Updated Profile Build UI to poll persisted trace detail after start instead of treating the start response as durable truth.
- Rendered run id, status, source documents, target roles, provider trace counts, all seven step labels/descriptions/statuses, and five-domain zero-count progress.
- Added empty states for extraction, verified candidates, and PersonaDocument version save.
- Updated web and contract module READMEs.
- Added a `.gitignore` exception so App Router route folders named `build` are not hidden by the generic `build/` ignore rule.

## Boundaries

- Did not change provider behavior.
- Did not call `runProfileExtraction` from UI.
- Did not implement verifier, merge, Persona version save, retention cleanup execution, Persona Chat, or proactive behavior.
- Did not create `/test`.
- Did not treat provider traces as final profile truth.
- Did not rename persisted DB step ids.
- Did not store Profile Build truth only in frontend state.

## Validation

- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 test` passed: 27 files, 159 tests.
- `npx -y pnpm@9.15.4 lint` passed.
- `npx -y pnpm@9.15.4 web:check` passed.
- `git diff --check` passed.
- Drift scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in touched implementation files had no production mock/fake runtime matches.

## Drift Scan Notes

- `placeholder` appears in the required Phase 1 Profile Preview and five-domain empty progress surfaces.
- `mock` appears in Vitest files only, where tests mock the external `fetch` boundary.
- README references to placeholders describe the intentional Phase 1 boundary.

## Known Gaps For Phase 2

- The worker still does not run provider extraction from the Profile Build job.
- No verifier, merge service, PersonaDocument version save, or retention cleanup execution is connected to the worker.
- No extracted candidate read model or merged PersonaDocument preview dashboard exists yet.
- Trace Console still has an overview route and JSON detail proxy, not a dedicated Profile Build detail UI page.
