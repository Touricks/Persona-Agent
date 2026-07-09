# 06 — R6 Trace Console

You are executing PersonaMemory UI Migration R6: Trace Console Design-Parity Sprint.

Use `00_universal_design_parity_contract.md`.

Do not start this sprint unless R5 passed.

## Routes in Scope

- `/workspaces/[workspaceId]/trace`
- `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]`
- `/workspaces/[workspaceId]/trace/chat/[sessionId]`
- `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]`

## Design Sources

Read relevant sections and surrounding context from:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- local imports, especially `support.js`

Locate sections using anchors:

```bash
rg -n "Trace Console|trace|timeline|drawer|detail|provider|tool|workflow|profile-build|chat trace|read-only|issues|filters" docs/reference/UI_design/project/PersonaMemory\ Observatory.dc.html
```

Read the surrounding sections top-to-bottom.

## Pre-implementation Route Composition Audit

Before coding, report:

- active trace overview route file;
- active profile-build trace route availability;
- active chat trace route files;
- active visual components;
- old Trace visual bodies to retire;
- read-only trace APIs to preserve;
- target design section(s).

## Objective

Replace Trace Console with Observatory read-only timeline/filter/detail experience and add the missing standalone profile-build trace detail page using existing read API if it is still missing.

## Visual Targets

- Read-only event timeline.
- Counters and category cards.
- Filters:
  - import;
  - binding;
  - role classification;
  - profile build;
  - provider/tool calls;
  - merge/version/head;
  - chat;
  - queue/worker;
  - issues.
- Detail drawer or detail page.
- Redacted error/warning panels.
- Tool order proof.
- Profile Build run detail:
  - steps;
  - candidates/verification;
  - merge/version/retention;
  - head movement if available.
- Chat detail:
  - role resolution;
  - ProfileBlock retrieval;
  - reply-status toolcall;
  - final response trace.

## Data/API Constraints

- Use only read-only trace APIs.
- Do not add write/repair/replay buttons.
- Do not create `/test`.
- Do not expose manual DTO construction.
- Do not let trace issues become PersonaDocument content.
- Do not show raw secrets/provider payloads beyond redacted policy.
- Do not fake trace events, workflow runs, chat toolcalls, or issues.

## Implementation Priority

1. Route composition replacement.
2. Trace overview visual parity.
3. Add standalone profile-build detail route if missing.
4. Migrate chat trace detail visual parity.
5. Preserve read-only behavior.

## Current UI Decommission

Stop rendering old Trace Console body compositions as active UI.

Final response must list:

- old trace overview body retired/no longer active;
- old trace detail bodies retired/no longer active;
- read APIs preserved;
- evidence that no write controls exist;
- any temporary coexistence with reason and deadline.

## Acceptance Checklist

- [ ] Trace overview visibly matches Observatory target.
- [ ] Active routes no longer render old Trace body composition.
- [ ] Profile-build trace detail route exists and uses existing GET/read API.
- [ ] Chat trace detail pages match Observatory detail style.
- [ ] No write controls exist.
- [ ] No `/test` route/page is added.
- [ ] Trace Console remains read-only.
- [ ] Long IDs are secondary/copyable metadata, not primary UX.
- [ ] No fake trace events/toolcalls/issues.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "/test|manual DTO|manualDto|fixture builder|EvidenceRef|ObservationRecord|PersonaDocument" apps packages docs/core docs/persona_memory_v10 -i
rg -n "method: ['\"]POST|\\.post\\(|\\.delete\\(|\\.patch\\(|write|repair|replay|create" apps/web/src/trace apps/web/app/workspaces -g '*.ts' -g '*.tsx' -i || true
rg -n "trace-console|persona_chat_tool_calls|assess_persona_reply_status|profile-build" apps packages -g '*.ts' -g '*.tsx'
rg -n "TraceConsoleWorkspaceView|TraceConsoleProfileBuildDetailView|TraceConsoleChatDetailView" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
```

## Browser Evidence

Capture screenshots for:

- `/workspaces/[workspaceId]/trace`
- `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]` if reachable
- chat trace detail if reachable

## Stop Gate

Do not continue to R7 if old Trace body remains active, if any write/repair/replay/test/manual DTO surface exists, if fake trace data is introduced, or if checks fail due to this sprint.
