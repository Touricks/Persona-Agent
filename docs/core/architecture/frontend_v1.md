# Frontend Architecture

Status: Accepted synthesis
Owner: Frontend maintainers
Last Updated: 2026-07-01
Applies To: Next.js App Router, MUI shell, route IA, UI migration
Depends On: `docs/persona_memory_v10/prompts/07011230-frontend-design/design-prd.md`, implementation task summaries
Blocks: UI migration
Decision State: Accepted

## 1. Executive Summary

The frontend is a workspace-first operational workbench. It should feel like a
product tool, not a marketing page. The next UI migration should preserve data
ownership while improving readability, state explanation, and visual hierarchy.

## 2. Current Reality

Implemented routes:

| Route | Purpose |
|---|---|
| `/` | Workbench Landing / workspace catalog. |
| `/workspaces/:workspaceId` | Workspace Home / module launcher. |
| `/workspaces/:workspaceId/import` | Source import. |
| `/workspaces/:workspaceId/roles` | Role Registry and speaker binding. |
| `/workspaces/:workspaceId/profile` | Profile split index. |
| `/workspaces/:workspaceId/profile/build` | Profile Build workflow. |
| `/workspaces/:workspaceId/profile/preview` | Active PersonaDocument dashboard. |
| `/workspaces/:workspaceId/chat` | Target role chat entry. |
| `/workspaces/:workspaceId/chat/:sessionId` | Durable Persona Chat session. |
| `/workspaces/:workspaceId/trace` | Trace overview. |
| `/workspaces/:workspaceId/trace/chat/:sessionId` | Chat session trace detail. |
| `/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId` | Message trace detail. |

Current UI stack:

- Next.js App Router.
- React client components for interactive modules.
- MUI components and icons.
- `AppShell` owns workspace navigation.
- Same-origin Next proxies call Fastify Product API.

## 3. Target State

UI migration should prioritize:

1. Workbench Landing.
2. Workspace Home.
3. Import.
4. Roles / Binding.
5. Profile Build.
6. Profile Preview.
7. Chat.
8. Trace.

The first viewport should always answer:

- which workspace am I in?
- what stage is this module in?
- what should I do next?
- what data backs this state?

## 4. Contracts / Interfaces

UI must read from Product API/Next proxy read models. It must not synthesize:

- workspace identity;
- source state;
- role/profile class;
- binding truth;
- PersonaDocument content;
- PersonaHead active commit;
- chat reply status;
- Trace rows.

## 5. Implementation Slices

Recommended UI migration order:

1. Navigation and shell information hierarchy.
2. Workbench Landing and Workspace Home polish.
3. Import and Roles workflow clarity.
4. Profile Build explainability redesign.
5. Profile Preview dashboard visual system.
6. Chat session and chat import confirmation polish.
7. Trace Console density/readability pass.

## 6. Acceptance Tests

- Browser validation is required for any route/UI/API-backed flow change.
- Free custom text input should appear only where the user is asking or saying
  something to the agent, or where the task explicitly requires source paste.
- Dates must be rendered without hydration mismatch.
- Mobile layouts must keep actions above long content where appropriate.

## 7. Open Decisions

- Whether `/workspaces` becomes an alias for `/`.
- Whether Profile Preview gets a commit/version selector in this UI pass.
- How much raw backend id detail remains visible outside Trace.

## 8. Related Docs

- `docs/persona_memory_v10/prompts/07011230-frontend-design/design-prd.md`
- `docs/logs/task_summary/037-profile-preview-dashboard.md`
- `docs/logs/task_summary/041-chat-session-message-api.md`
- `docs/logs/task_summary/044-chat-transcript-import-runtime-ui.md`
