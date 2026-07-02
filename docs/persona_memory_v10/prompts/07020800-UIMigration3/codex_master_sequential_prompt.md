# Codex Master Prompt — PersonaMemory UI Migration Sequential Execution

You are executing PersonaMemory UI Migration after a partial R1 Observatory shell/workbench/home rescue.

The user wants a sequential implementation, but you must **not** blindly run through all modules. You must execute one sprint at a time with a hard stop gate after each sprint. If a sprint fails visual parity, data truth, route composition replacement, or checks, stop and report instead of continuing.

## 0. Read the Universal Contract First

Read and follow:

- `docs/persona_memory_v10/prompts/07020800-UIMigration3/tasks/00_universal_design_parity_contract.md`

If this file is not present, use the embedded rules from this master prompt:

- Source Double-Check Gate.
- Full Design Read Gate.
- Ambiguity Stop Rule.
- Replacement Contract.
- Visual Translation Rule.
- Data Truth Rule.
- Route Composition Audit.
- Per-Sprint Stop Gate.

## 1. Current Known Audit State

The previous audit verdict was:

- Reject as a full latest-UI-sprint pass.
- Accept only the narrow claim that `/` and `/workspaces/[workspaceId]` render the new Observatory composition directly.
- Broader claim fails because active workspace subroutes still render old module bodies inside the new `AppShell`.
- Some product-like readiness/status UI is hardcoded rather than fully API/read-model backed.

Therefore, before R2, you must complete R1.5 and pass its gate.

## 2. Sequence

Execute in this order:

1. `tasks/01_r1_5_shell_home_parity_gate.md`
2. `tasks/02_r2_import_roles.md`
3. `tasks/03_r3_profile_build.md`
4. `tasks/04_r4_preview_restore.md`
5. `tasks/05_r5_chat_import.md`
6. `tasks/06_r6_trace_console.md`
7. `tasks/07_r7_qa_evidence.md`

Do not continue to the next task unless the current task passes its acceptance checklist and standard checks, or the only failures are explicitly unrelated pre-existing issues and the user has agreed to proceed.

## 3. Full Design Read Once, Then Section Deep-Dives

Before implementing R1.5, read in full:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- `docs/reference/UI_design/project/PersonaMemory Landing.dc.html`
- all local imports, especially `support.js`

Record line counts and imports followed.

Before each subsequent sprint, reread the relevant design section and surrounding context. Do not rely on stale line numbers alone; use `rg` to locate section anchors and inspect the surrounding HTML/CSS.

## 4. Implementation Priority

This is a visual/design parity migration.

Priority order in every sprint:

1. Route composition replacement.
2. Visual parity with the Observatory section.
3. Preservation of real API/read-model behavior.
4. Truthful loading/empty/unknown states for missing data.
5. Tests and browser evidence.

Do not spend the first hour on backend read-model expansion unless the route cannot truthfully render at all.

## 5. Required Sprint Log

Create or update:

- `docs/audit/ui-migration-sprint-log.md`

After each sprint add:

```md
## Sprint R{N}: {name}

- Routes in scope:
- Design sections read:
- Imports followed:
- Old visual components retired:
- Data hooks/API clients preserved:
- Product-like status/count sources:
- Screenshots:
- Checks run:
- Result: pass/fail/blocked
- Continue recommendation:
```

## 6. Required Stop Conditions

Stop and ask/report if:

- Source double-check fails.
- Design files/imports cannot be read.
- You cannot map route to target design section.
- R1.5 does not pass.
- Any route in the current sprint still renders the old module body as active UI after implementation.
- Product-like status/count/readiness is hardcoded.
- You add fake product state.
- You create `/test` or manual DTO builder surfaces.
- Trace Console becomes writable.
- Chat runtime boundaries are affected unexpectedly.
- Required checks fail due to your changes.

## 7. Final Response After the Whole Run

Only if all sprint gates pass, respond with:

1. Overall route-by-route completion table.
2. Screenshots/evidence paths.
3. Sprint log path.
4. Commands run.
5. Remaining known limitations.
6. Confirmation that no fake product state, old/new toggle, `/test`, or manual DTO builder was added.

If you stop early, respond with:

1. Sprint where you stopped.
2. Exact failing gate.
3. Files changed before stopping.
4. Screenshot/evidence if any.
5. User decision needed.
