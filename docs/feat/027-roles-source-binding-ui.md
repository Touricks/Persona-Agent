---
type: feat
scope: roles
layers: [api,web]
status: completed
date: 2026-06-30
---

# Task 027 Summary: Roles Source Binding UI

Date: 2026-06-30

## Scope

- Fixed the post-import Roles flow where imported source content appeared to disappear after clicking `Go to Roles`.
- Wired the runtime API bootstrap to inject `RoleBindingService`.
- Added source binding summary contracts, DB read model, API route, and same-origin web proxy routes.
- Replaced the workspace Roles placeholder shell with a data-backed source speaker binding UI.
- Updated Import success navigation to include the imported `sourceDocumentId`.

## Files Changed

- `apps/api/README.md`
- `apps/api/src/api.test.ts`
- `apps/api/src/role-binding-service.ts`
- `apps/api/src/routes/roles.ts`
- `apps/api/src/runtime-services.ts`
- `apps/api/src/server.ts`
- `apps/web/README.md`
- `apps/web/app/api/workspaces/[workspaceId]/roles/route.ts`
- `apps/web/app/api/workspaces/[workspaceId]/sources/route.ts`
- `apps/web/app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speaker-bindings/route.ts`
- `apps/web/app/api/workspaces/[workspaceId]/sources/[sourceDocumentId]/speakers/route.ts`
- `apps/web/app/workspaces/[workspaceId]/roles/page.tsx`
- `apps/web/src/import/ImportConversationPage.tsx`
- `apps/web/src/import/ImportConversationPage.test.tsx`
- `apps/web/src/index.ts`
- `apps/web/src/roles/RoleRegistryPage.tsx`
- `apps/web/src/roles/RoleRegistryPage.test.tsx`
- `apps/web/src/roles/role-binding-client.ts`
- `apps/web/src/roles/role-binding-client.test.ts`
- `apps/web/src/workspaces/WorkspaceModulePages.tsx`
- `packages/contracts/README.md`
- `packages/contracts/src/contracts.test.ts`
- `packages/contracts/src/gate-metadata.ts`
- `packages/contracts/src/source-role.ts`
- `packages/db/README.md`
- `packages/db/src/role-repository.ts`
- `packages/db/src/role-repository.test.ts`
- `docs/logs/task_summary/027-roles-source-binding-ui.md`

## Validation

- `npx -y pnpm@9.15.4 typecheck`: passed.
- `npx -y pnpm@9.15.4 test`: passed, 22 files and 126 tests.
- `npx -y pnpm@9.15.4 lint`: passed.
- `npx -y pnpm@9.15.4 web:check`: passed.
- Implementation scan for TODO/FIXME/stub/placeholder/mock/fake/dummy in touched implementation files: no matches.
- Product-state scan for localStorage/sessionStorage/.persona/test-route patterns in touched implementation files: no matches.
- Scoped `git diff --check` for touched files: passed.
- Full `git diff --check` is blocked by a pre-existing trailing whitespace line in uncommitted `AGENTS.md`.
- Manual Playwright smoke passed: imported `feishu_input.txt`, navigated with `sourceDocumentId`, saw 3 source speakers, confirmed one new target role binding, and observed `1/3 bound`.

## Notes

- The fix does not auto-generate roles, start Profile Build, or touch provider-backed behavior.
- The Role Registry UI uses source speaker labels as default role display names for `create_new` and does not introduce free text role creation.
- MUI MCP docs were requested through tool discovery, but `useMuiDocs` / `fetchDocs` were not available in this session; implementation follows the existing project MUI patterns.
