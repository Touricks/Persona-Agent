# 04 — R4 Profile Preview, Version History, and Restore

You are executing PersonaMemory UI Migration R4: Profile Preview, Version History, and Restore Design-Parity Sprint.

Use `00_universal_design_parity_contract.md`.

Do not start this sprint unless R3 passed.

## Route in Scope

- `/workspaces/[workspaceId]/profile/preview`

Compatibility route note:

- `/workspaces/[workspaceId]/profile` may remain a route index / redirect / link hub, but it must not host the old full Profile UI.

## Design Sources

Read relevant sections and surrounding context from:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- local imports, especially `support.js`

Locate sections using anchors, not stale line numbers only:

```bash
rg -n "Profile Preview|Preview|Version|Restore|Role Profile|Dialogue Style|Decision|Relationship Memory|Topic Memory|active profile|PersonaDocument" docs/reference/UI_design/project/PersonaMemory\ Observatory.dc.html
```

Then read the surrounding sections top-to-bottom.

## Pre-implementation Route Composition Audit

Before coding, report:

- active route file;
- active visual component;
- old Preview visual body to retire;
- version/restore API availability;
- data hooks/API clients/read models to preserve;
- target design section(s);
- whether `/workspaces/[workspaceId]/profile` is a safe index/redirect or old UI.

## Objective

Replace the current Profile Preview page with the Observatory five-domain memory dashboard and version timeline.

## Visual Targets

- Target selector.
- Active profile/version chip.
- Active commit metadata.
- Five-domain collapsible/glass panels:
  - Role Profile;
  - Dialogue Style;
  - Decision / Action;
  - Relationship Memory;
  - Topic Memory.
- Empty domain states.
- Version timeline.
- Historical/active version states.
- Restore button and confirmation modal.
- Clear copy that profile sections are read models, not direct editable DB rows.

## Restore Behavior

If safe Product API restore already exists:

- wire UI confirmation to it.

If restore Product API does not exist:

- implement the smallest safe API wrapper around existing repository/service semantics;
- do not create a new commit;
- do not replay source;
- do not recover discarded raw source;
- write or preserve HeadMovementAudit according to backend pattern.

Required restore copy:

> Restore selects this historical Persona version as the active version. Existing version records are kept. Restore does not recover discarded source files or create a new memory version.

Avoid copy such as:

- revert commit;
- branch;
- rewrite history;
- unmerge source;
- restore conversation file.

## Data/API Constraints

- Preview shows PersonaDocument/read model only.
- Do not expose raw source text.
- Do not expose raw provider traces.
- Do not add direct profile editing.
- Source-discarded historical documents must remain readable if API supports them.
- Restore must move active head only and must not create PersonaVersionCommit.

## Implementation Priority

1. Route composition replacement.
2. Visual parity for active preview and five-domain panels.
3. Version timeline.
4. Restore confirmation/API wiring.
5. Only minimal backend route if missing.

## Current UI Decommission

Stop rendering the old ProfilePreviewPage body composition as active visual UI.

Final response must list:

- old visual component retired/no longer active;
- data hooks/API clients preserved;
- restore route/API touched, if any;
- evidence that restore does not create a commit;
- any temporary coexistence with reason and deadline.

## Acceptance Checklist

- [ ] Profile Preview visibly matches target Observatory memory dashboard.
- [ ] Active route no longer renders old Preview body composition.
- [ ] Five domains are clear and collapsible/sectioned.
- [ ] Version timeline is visible when version data exists.
- [ ] Restore confirmation exists when restore is available.
- [ ] Restore moves active head only and does not create PersonaVersionCommit.
- [ ] No raw source text appears in Preview.
- [ ] No direct profile edit UI appears.
- [ ] `/workspaces/[workspaceId]/profile` does not expose old full Profile UI.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "restore|activeCommitId|persona_heads|persona_head_move_audits|persona_version_commits" apps packages -g '*.ts' -g '*.tsx'
rg -n "rawText|canonical_conversation_messages|provider_traces|quote" apps/web/src/profile apps/web/app/workspaces -g '*.ts' -g '*.tsx' || true
rg -n "branch|rebase|rewrite history|unmerge|restore conversation" apps packages docs -i || true
rg -n "ProfilePreviewPage|ProfileRouteIndexPage" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
```

## Browser Evidence

Capture screenshots for:

- `/workspaces/[workspaceId]/profile/preview`
- restore confirmation modal if reachable

## Stop Gate

Do not continue to R5 if old Preview body remains active, if restore semantics are unsafe, if raw source text leaks in Preview, or if checks fail due to this sprint.
