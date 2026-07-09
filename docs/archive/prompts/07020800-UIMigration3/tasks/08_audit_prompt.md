# 08 — Post-Implementation Audit Prompt

Use this after Codex completes R1.5–R7 or stops mid-run.

Audit only. Do not modify product code.

## Source Double-Check

Run:

```bash
pwd
git status --short --branch
find docs/reference/UI_design -maxdepth 5 -type f | sort | sed -n '1,160p'
find apps/web/app -maxdepth 8 -type f | sort
```

If this is not the PersonaMemory v10 repo, stop and ask the user to double-check.

## Audit Questions

For the latest UI migration work, answer with exact evidence:

1. Do active routes render the new Observatory page composition directly, or do they still render old UI inside the new shell?
2. Are any legacy/current/new toggles, feature flags, fallbacks, query-param variants, or alternate old routes still exposing previous UI?
3. Does every product-like UI field come from real API/read-model/hooks or explicit empty/loading/unknown state rather than demo/fake/hardcoded state?
4. Did Codex fully replace each module body for migrated routes, or only wrap old module bodies in `AppShell`?
5. Are `ready`, `completed`, counts, activity, chat status, trace status, restore status, and version status data-backed?
6. Did any route copy prototype-local state or demo mutation logic from `docs/reference/UI_design`?
7. Did any route introduce `/test`, manual DTO builders, fake product objects, or Trace write controls?
8. Did Chat preserve reply-status ownership and ordinary-chat memory-write boundaries?
9. Did Restore preserve head-move-only semantics?
10. Did the implementation capture browser screenshots/evidence for every migrated route?

## Required Route Verdict Table

Produce a table:

```text
route | composition verdict | old component still rendered? | data truth verdict | visual parity verdict | evidence file:line | screenshot evidence | pass/fail
```

Routes:

- `/`
- `/workspaces/[workspaceId]`
- `/workspaces/[workspaceId]/import`
- `/workspaces/[workspaceId]/roles`
- `/workspaces/[workspaceId]/profile`
- `/workspaces/[workspaceId]/profile/build`
- `/workspaces/[workspaceId]/profile/preview`
- `/workspaces/[workspaceId]/chat`
- `/workspaces/[workspaceId]/chat/[sessionId]`
- `/workspaces/[workspaceId]/trace`
- `/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]`
- `/workspaces/[workspaceId]/trace/chat/[sessionId]`
- `/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]`

## Required Scans

```bash
rg -n "legacy|classic|oldUi|currentUi|newUi|useOld|useLegacy|uiVariant|featureFlag|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "hardcoded.*ready|status: ['\"]ready['\"]|label: ['\"]ready['\"]" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "/test|manual DTO|manualDto|fixture builder|repair|replay" apps packages docs/core docs/persona_memory_v10 -i || true
rg -n "ImportConversationPage|RoleRegistryPage|ProfileBuildPage|ProfilePreviewPage|PersonaChatPage|PersonaChatSessionPage|TraceConsoleWorkspaceView|TraceConsoleProfileBuildDetailView|TraceConsoleChatDetailView" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
rg -n "replyStatus|PersonaReplyStatus|assess_persona_reply_status" apps packages -g '*.ts' -g '*.tsx'
rg -n "restore|activeCommitId|persona_head_move_audits|persona_version_commits" apps packages -g '*.ts' -g '*.tsx'
```

## Required Output

Create or update:

- `docs/audit/ui-migration-post-implementation-audit.md`

Include:

1. Executive verdict: accept / partial accept / reject.
2. Top blockers.
3. Route verdict table.
4. Old components still rendered.
5. Product-like status/count data source table.
6. Screenshot/evidence table.
7. Product boundary checklist.
8. Recommendation: continue / targeted rework / rollback.

Final response should summarize the audit path, commands run, and whether product code changed.
