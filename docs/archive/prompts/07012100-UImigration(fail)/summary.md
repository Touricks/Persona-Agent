Execute PersonaMemory v10 UI Migration Phase 1 - Phase 8 one by one.
Before doing anything, perform the Source Double-Check Gate.

Target UI Replacement Contract:
This migration is a replacement migration, not an additive dual-UI rollout.

For every route/surface in the current phase:
- The final user-facing route must render one target Observatory-style implementation, not both the old current UI and the new UI_design state.
- Reuse current API clients, contracts, data hooks, server routes, DTOs, and data-backed behavior when they are valid.
- Do not preserve current visual layout, current navigation structure, current light operational shell, old card hierarchy, old copy, old status presentation, or old route-level page composition as an alternate user-facing state.
- Do not introduce UI toggles, feature flags, tabs, query params, env flags, “legacy/classic/current/new” variants, or parallel routes that allow users to switch between the old UI and the UI_design implementation.
- If an old visual component contains useful data-loading logic, extract the data logic into a hook/client/read-model helper, then retire or stop rendering the old visual component.
- Compatibility routes are allowed only as redirects or workspace-selection blockers. They must not continue to host old full-page UI.
- At the end of the phase, report which current UI components/routes were replaced, retired, deleted, or reduced to non-rendering data helpers.

Source Double-Check Gate:
1. Run:
   pwd
   git status --short --branch
   find docs/reference/UI_design -maxdepth 4 -type f | sort | sed -n '1,120p'
   find docs/core -maxdepth 4 -type f | sort | sed -n '1,160p'
   find docs/persona_memory_v10/product -maxdepth 4 -type f | sort | sed -n '1,160p'
   find apps packages -maxdepth 3 -name package.json -print | sort

2. Verify all of the following:
   - The repository is the PersonaMemory v10 repository, not an unrelated product checkout.
   - `docs/reference/UI_design/` exists and contains PersonaMemory UI design assets.
   - `docs/core/` exists and contains PersonaMemory technical/current-state docs.
   - `docs/persona_memory_v10/product/` exists and contains PersonaMemory product docs.
   - The app stack matches PersonaMemory v10 expectations: apps/web, apps/api, apps/worker, packages/contracts, packages/db, packages/persona-core, packages/deepagent-runtime or equivalent current names.

3. If any of these checks fail, STOP. Do not create PersonaMemory routes, DTOs, placeholder components, or UI-only fake screens. Report:
   - pwd
   - git status
   - missing path or mismatch
   - exact reason implementation is unsafe
   - ask the user to double-check the repository and document paths before continuing.

4. If checks pass, continue with the phase scope only.

Canonical references:
- UI target source: `docs/reference/UI_design/`
- Technical/current-state docs: `docs/core/`
- Product docs: `docs/persona_memory_v10/product/`
- Audit report: `docs/audit/2026-07-01-persona-memory-v10-ui-migration-audit.md` or the current audit file in `docs/audit/`

Non-negotiable Migration Shape:
This is a target-state replacement migration.

Codex must not produce a UI where the old/current app UI and the `docs/reference/UI_design/` UI coexist as parallel user-facing states. The desired result is not “old UI plus new skin”; it is a route-by-route replacement of the current visual/page composition with the target Observatory-style composition, while preserving valid backend-backed behavior.

Allowed to preserve:
- Product API calls
- Zod contracts and DTO parsing
- data hooks and API clients
- repository-backed read models
- tested business behavior
- accessibility behavior that remains compatible with the target UI

Not allowed to preserve as user-facing UI:
- current light operational shell
- old navigation structure
- old route-level page composition
- old generic module cards
- old status/readiness presentation
- old ID-heavy operational panels
- old copy that conflicts with UI_design
- current page as fallback/legacy/alternate mode

Implementation rule:
If useful logic is trapped inside an old visual component, extract the logic into a hook/client/helper first. Then replace or retire the old rendered component. Do not keep both rendered implementations.

Final response requirement for every phase:
Include a “Current UI decommission” section listing:
- old visual components/routes retired;
- old components still present but no longer rendered by active routes;
- data logic extracted/reused;
- any unavoidable temporary coexistence, with reason, owner, and deadline.
Temporary coexistence is not accepted unless explicitly called out as a blocker.

Hard boundaries:
- Do not copy prototype DOM, inline CSS, or prototype-local mutation logic from UI design HTML.
- Translate the design intent into the existing Next/MUI/React implementation.
- Product truth must come from Product API / repositories / Postgres-backed read models.
- Do not create browser-local product truth.
- Do not add mock/fake/stub/dummy product data to P0 UI paths.
- Do not create `/test`.
- Do not expose manual DTO builders.
- Do not make Trace Console writable.
- Do not make ordinary Persona Chat update long-term memory.
- Do not let final response own or overwrite `replyStatus`.
- Do not implement Agentopia simulation, reward, MBTI, Big Five, numeric trait, proactive sending, or other P1/P2 features in P0.
