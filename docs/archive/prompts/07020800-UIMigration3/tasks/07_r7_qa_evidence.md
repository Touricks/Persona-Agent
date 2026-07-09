# 07 — R7 Cross-module QA, Visual Polish, and Evidence Pack

You are executing PersonaMemory UI Migration R7: Cross-module QA, Visual Polish, and Evidence Pack.

Use `00_universal_design_parity_contract.md`.

Do not start this sprint unless R6 passed.

## Scope

All migrated P0 routes:

- `/`
- `/workspaces/[workspaceId]`
- `/workspaces/[workspaceId]/import`
- `/workspaces/[workspaceId]/roles`
- `/workspaces/[workspaceId]/profile/build`
- `/workspaces/[workspaceId]/profile/preview`
- `/workspaces/[workspaceId]/chat`
- `/workspaces/[workspaceId]/chat/[sessionId]`
- `/workspaces/[workspaceId]/trace`
- trace detail routes

## Objective

Run final visual consistency, route composition, data truth, and product boundary QA. Do not add new features except trivial bug fixes required for QA.

## Tasks

### 1. Visual consistency pass

Verify and polish:

- cosmic background;
- sidebar;
- headings;
- cards;
- chips;
- buttons;
- forms;
- timelines;
- drawers;
- empty/loading/error states;
- responsive behavior.

### 2. Route composition audit

Verify no active migrated route renders old light UI or old page composition.

For every route, report:

- route file;
- active visual component;
- target Observatory component;
- old component retired/no longer active;
- data/API source.

### 3. No dual UI gate

Verify:

- no old/new toggle;
- no legacy mode;
- no fallback old page;
- no hidden old panel;
- no query-param UI variant;
- no feature flag exposing old UI.

### 4. Data truth gate

Verify:

- no fake product state;
- no prototype demo mutations;
- no browser-local product truth;
- no hardcoded product-like readiness/status/counts;
- missing data is empty/loading/unknown/hidden.

### 5. Product boundary gate

Verify:

- target/context/other semantics;
- restore does not create commit;
- chat status is tool/backend-owned;
- ordinary chat does not write memory;
- Trace read-only;
- no Agentopia simulation/reward/numeric/personality/proactive/real IM features.

### 6. Evidence pack

Create or update:

- `docs/audit/ui-migration-evidence-pack.md`

Include:

- screenshot paths;
- command results;
- browser blockers;
- route-by-route verdict;
- final gap register;
- deferred P1 list.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "TODO|FIXME|stub|placeholder|mock|fake|dummy" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "legacy|classic|oldUi|currentUi|newUi|useOld|useLegacy|uiVariant|featureFlag|fallbackUi" apps/web -g '*.ts' -g '*.tsx' -i || true
rg -n "PersonaSnapshot|EvidenceGap\\[\\]|direct \\| applied \\| bounded \\| no_answer|/test" apps packages docs/core docs/persona_memory_v10 -g '*.ts' -g '*.tsx' -g '*.md' || true
rg -n "replyStatus|PersonaReplyStatus|assess_persona_reply_status" apps packages -g '*.ts' -g '*.tsx'
rg -n "localStorage|sessionStorage" apps packages -g '*.ts' -g '*.tsx'
rg -n "manual DTO|manualDto|fixture builder|repair|replay" apps packages docs/core docs/persona_memory_v10 -i || true
rg -n "hardcoded.*ready|status: ['\"]ready['\"]|label: ['\"]ready['\"]" apps/web -g '*.ts' -g '*.tsx' -i || true
```

## Browser Smoke

Use existing Playwright/browser scripts if available. Otherwise run manual browser smoke and document blockers.

Smoke flow:

1. Load `/`.
2. Create/open workspace.
3. Open Workspace Home.
4. Import source.
5. Bind speakers.
6. Verify target/context/other explanation.
7. Open Profile Build.
8. Run build or verify readiness if provider/env unavailable.
9. Open Profile Preview.
10. Restore older version if fixture/API exists.
11. Open Persona Chat.
12. Send or inspect message/status if provider/env exists.
13. Open chat Trace.
14. Open Trace overview/profile-build detail.
15. Open explicit transcript import modal.

Capture screenshots for each migrated route.

## Final Response

Include:

1. Evidence pack path.
2. Screenshots captured.
3. Commands run.
4. Route-by-route pass/fail.
5. No-dual-UI status.
6. Product boundary status.
7. Remaining P0 blockers.
8. Deferred P1 list.
9. Confirmation that no fake product state, old/new toggle, `/test`, or manual DTO builder was added.
