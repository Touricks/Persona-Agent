# UI Migration Readiness Slice

Status: Accepted synthesis
Owner: Frontend and product maintainers
Last Updated: 2026-07-01
Applies To: Next UI migration phase
Depends On: `docs/core/architecture/frontend_v1.md`
Blocks: UI migration kickoff
Decision State: Accepted

## 1. Goal

Prepare the existing data-backed workbench for a visual and interaction redesign
without changing product truth ownership.

## 2. Current UI Assets

Theme baseline:

- background default `#f7f8f5`;
- primary `#1f6f68`;
- secondary `#8b4a62`;
- border radius `8px`;
- Inter/system typography;
- MUI icons and cards.

Product routes are present for Workbench, Import, Roles, Profile Build, Profile
Preview, Chat, and Trace.

## 3. Recommended Migration Order

1. AppShell navigation and workspace identity.
2. Workbench Landing and Workspace Home.
3. Import and Roles workflow.
4. Profile Build explainability.
5. Profile Preview dashboard.
6. Persona Chat and explicit chat import.
7. Trace Console readability.

## 4. Hard Boundaries

- Keep Trace read-only.
- Keep Profile Preview read-only.
- Keep Persona Chat ordinary messages from updating memory.
- Keep explicit chat import confirmation.
- Keep data-backed selectors for workspace, roles, sources, commits, and sessions.
- Keep raw source text out of long-term preview surfaces.

## 5. Acceptance Evidence

Each migrated screen needs:

- static render tests where practical;
- client/proxy tests for API-backed state;
- browser smoke after restart;
- no new production mock/fake/stub drift;
- module README update if source files change.
