# 03 — R3 Profile Build

You are executing PersonaMemory UI Migration R3: Profile Build Design-Parity Sprint.

Use `00_universal_design_parity_contract.md`.

Do not start this sprint unless R2 passed.

## Route in Scope

- `/workspaces/[workspaceId]/profile/build`

## Design Sources

Read relevant sections and surrounding context from:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- local imports, especially `support.js`

Locate sections using anchors, not stale line numbers only:

```bash
rg -n "Profile Build|Build readiness|readiness|seven|timeline|domain|RoleProfile|Dialogue|Decision|Relationship|Topic|completed_no_delta|candidate|merge|version|retention" docs/reference/UI_design/project/PersonaMemory\ Observatory.dc.html
```

Then read the surrounding sections top-to-bottom.

## Pre-implementation Route Composition Audit

Before coding, report:

- active route file;
- active visual component;
- old Profile Build visual body to retire;
- data hooks/API clients/read models to preserve;
- target design section(s);
- current status field sources.

## Objective

Replace the current Profile Build visible page composition with the Observatory-aligned readiness + build timeline + domain progress experience.

The active route must not render the old technical/ID-heavy Profile Build body after this sprint. Long IDs may remain only as secondary copyable metadata or Trace-only detail.

## Visual Targets

- Build readiness glass panel.
- Target selector / build scope summary.
- Source readiness, binding readiness, role class readiness.
- Clear target/context/other participation copy.
- Seven-step timeline:
  1. prepare build;
  2. extract profile patch;
  3. verify candidate signals;
  4. merge profile patch;
  5. save persona version;
  6. retention cleanup;
  7. write trace.
- Five-domain progress cards:
  - `role_profile`;
  - `dialogue_style`;
  - `decision_action`;
  - `relationship_memory`;
  - `topic_memory`.
- Running / queued / completed / completed_no_delta / failed / cancelled states.
- Candidate/rejection/merge/version/retention summaries only when data-backed.
- Trace link styled as Observatory action.

## Data/API Constraints

- Preserve existing profile build API and polling.
- Do not change worker/runtime semantics.
- Provider output must remain candidate input, not PersonaDocument truth.
- `completed_no_delta` must not imply a new commit.
- failed save/merge must not imply head movement.
- Do not show raw provider payload as accepted memory.
- Do not invent build runs, run progress, domain results, or trace events.

## Implementation Priority

1. Route composition replacement.
2. Visual parity of readiness/timeline/domain cards.
3. Reuse existing run detail/read model.
4. If detail fields are missing, show target-style `not available yet` panels.
5. Do not add large backend read models in this sprint.

## Current UI Decommission

Stop rendering the old ProfileBuildPage body composition as active UI.

Final response must list:

- old visual component retired/no longer active;
- data hooks/API clients preserved;
- old ID-heavy panels removed or demoted to Trace/secondary metadata;
- any temporary coexistence with reason and deadline.

## Acceptance Checklist

- [ ] Profile Build page visibly matches target Observatory build workflow.
- [ ] Active route no longer renders old technical body composition.
- [ ] Seven-step progress is prominent.
- [ ] Five-domain progress is prominent.
- [ ] Build readiness is understandable without reading raw IDs.
- [ ] All run states render with target styling.
- [ ] No old technical panel remains as the main page.
- [ ] No fake build run/progress/domain result is invented.
- [ ] Provider raw payload is not displayed as accepted memory.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "completed_no_delta|prepare_build|extract_profile_patch|verify_candidate_signals|merge_profile_patch|save_persona_version|retention_cleanup|write_trace" apps packages -g '*.ts' -g '*.tsx'
rg -n "provider_traces|rawProvider|raw payload|PersonaDocument" apps/web/src/profile apps/web/app/workspaces -g '*.ts' -g '*.tsx' || true
rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "ProfileBuildPage" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
```

## Browser Evidence

Capture screenshot for:

- `/workspaces/[workspaceId]/profile/build`

## Stop Gate

Do not continue to R4 if the old Profile Build body remains active, if build/product state is fake/hardcoded, or if checks fail due to this sprint.
