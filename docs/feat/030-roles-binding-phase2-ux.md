---
type: feat
scope: roles
layers: [web]
status: completed
date: 2026-06-30
---

# Task 030 Summary: Role Registry Binding Phase 2 UX

Date: 2026-06-30

## Scope

Implemented the frontend Phase 2 Role Registry and Source Speaker Binding UX update on top of the Phase 1 backend/API work.

This task keeps binding truth in the Product API/Postgres while allowing frontend draft decisions before the user commits the complete active source.

## Changes

- Replaced the transitional Roles page action-button UI with a target/context Role Registry and source speaker decision workflow.
- Added target/context role lists showing `displayName`, `note`, `createdAt`, and `updatedAt`.
- Added role display-field editing through the same-origin `PATCH /api/workspaces/:workspaceId/roles/:roleId` proxy.
- Split source summaries into Pending sources and Processed sources / Source history.
- Added pending source delete confirmation through the same-origin `DELETE /api/workspaces/:workspaceId/sources/:sourceDocumentId` proxy.
- Replaced per-speaker immediate action buttons with one grouped decision UI for existing target, new target, existing context, new context, and other.
- Added one `Commit bindings` action for the active pending source, disabled until every source speaker has one valid draft decision.
- Updated Role Registry client tests and render/helper tests for role listing, source split, five-decision payloads, role update, pending source deletion, and legacy action removal.
- Updated `apps/web/README.md` and `docs/logs/logs.md` for the new web module behavior and the explicit displayName/note free-text rationale.

## Boundaries

- Did not implement Profile Build, extraction, merge, persona versioning, Persona Chat, proactive messages, or `/test`.
- Did not add backend contracts, DB migrations, Redis/BullMQ/local-file product truth, or direct DB calls from web.
- Did not expose `other` as a Role Registry role.
- Did not display raw original source text in processed source history.

## Validation

- Targeted `@persona-memory/web` TypeScript check passed.
- Targeted Role Registry tests passed: 2 files, 13 tests.
- `npx -y pnpm@9.15.4 typecheck` passed.
- `npx -y pnpm@9.15.4 test` passed: 23 files, 141 tests.
- `npx -y pnpm@9.15.4 lint` passed.
- `npx -y pnpm@9.15.4 web:check` passed.
- `git diff --check` passed.
- Implementation scan for `TODO|FIXME|stub|placeholder|mock|fake|dummy` in touched implementation files had no matches.
- Test-only `mock` matches remain in Role Registry client tests for fetch boundary responses.
- Legacy action scan found no production `Unknown`, `Ignore`, `Create other`, or `Bind 说话人` buttons; remaining matches are TypeScript `unknown`, legacy rejection/compatibility tests, or the required `Other = ignored/discarded...` explanation text.

## Manual Smoke

- Opened `/workspaces/workspace_8421f90d-d6b5-4384-a1f3-198416d81490/import`.
- Uploaded `docs/reference/input_example/feishu_input.txt`.
- Confirmed `Upload file` and `Import source` stayed in the same row above the long raw text field.
- Imported successfully with 157 canonical messages and 3 source speakers.
- Followed `Go to Roles` with `sourceDocumentId`.
- Confirmed the source appeared under Pending sources with 3 unbound speakers and `Commit bindings` disabled at 0/3.
- Selected `New target`, `New context`, and `Other`, added a context note, and committed once.
- Confirmed the source moved to Processed sources / Source history with 3/3 bound.
- Confirmed Role Registry showed one target and one context role; `other` did not become a role.
- Imported a second accidental source and deleted it through the pending source confirmation dialog.
- Refreshed and confirmed Pending sources was empty while processed history remained.

## Notes

- MUI MCP tool discovery did not expose `useMuiDocs` or `fetchDocs` in this session, so the implementation follows existing project MUI component patterns.
- The new role displayName and note inputs are intentional product fields for user-owned target/context people metadata, not profile-memory extraction inputs.
