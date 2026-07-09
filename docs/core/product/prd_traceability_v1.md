# PRD Traceability

Status: Accepted synthesis
Owner: Product, engineering, QA
Last Updated: 2026-07-02
Applies To: PersonaMemory v10 validation and demo readiness
Depends On: `docs/customers/PRD_v10.md`, `docs/logs/task_summary/`
Blocks: Release and judging readiness claims
Decision State: Accepted

## 1. Traceability Matrix

| PRD goal | Implementation evidence | Validation evidence |
|---|---|---|
| Workspace catalog and workspace-scoped modules | Workbench Landing, Workspace Home, AppShell routes. | Workspace API/web tests; browser smoke in task summaries. |
| Multi-source import | Source import service, canonical message storage, import quality report. | Import API tests, Postman collections, source import UI tests. |
| Per-source speaker binding | Role Registry, source summaries, speaker binding actions. | Role repository/API/web tests; processed/pending source smoke. |
| target/context/other policy | Workspace roles and speaker binding decisions. | Role tests reject other-as-role drift; Profile Build excludes other. |
| Profile Build workflow | ProfileBuildRepository, worker orchestration, provider extraction, verifier, deterministic merge, retention cleanup. | Task 033-039 reports; typecheck/test/lint; provider/browser smoke. |
| Five-domain PersonaDocument | PersonaDocument contracts, version save, profile blocks, Profile Preview read model. | Profile Preview tests and task 037. |
| Persona Chat | Session API, durable messages, chat-response worker, DeepAgent orchestrator. | Task 040-042 reports and runtime smoke. |
| Chat Trace | Trace Console chat session/message detail routes. | Task 043 browser and API smoke. |
| Explicit chat import | Runtime DI, chat transcript import API, UI confirmation, idempotency. | Task 044 browser/API smoke. |
| Trace Console read-only | Trace routes and UI have no write actions. | Trace read-only tests and drift scans. |
| Target-state UI replacement | Workbench, Import, Roles, Profile Build, Preview, Chat, and Trace routes render one Product API-backed Observatory-style implementation. | UI migration task summaries 045-051 and `docs/audit/ui-migration-evidence-pack.md`. |

## 2. Remaining Demo Risks

Resolved 2026-07-02: async failures are now user-visible. Exhausted profile
builds reach a durable `failed` run status, exhausted chat replies report
`failed` on response-status, and the chat page polls reply status instead of
requiring a manual refresh (task summary 052).

Still open:

- Raw backend ids can still be polished in secondary audit/detail surfaces.
- Date formatting must continue to avoid hydration mismatch. The three Trace
  Console date formatters still lack `timeZone: "UTC"` (see
  `docs/audit/claude/20260702_ui_gap_attribution_report.md` F4).
- Root route `/` is still a pre-auth placeholder; the Workbench catalog lives
  at `/workbench` (same report, F2).
- The Import submit button still renders below the long text area (same
  report, F3).
- A full repeatable Playwright E2E workflow script is still P1; current browser
  evidence is recorded in the Phase 7 evidence pack.
- Newman is not installed locally, so Postman collections were JSON-validated
  but not Newman-run in Phase 7.
- Persona Chat should not imply ordinary chat mutates long-term memory.
- If the worker process is offline, builds/replies remain `queued`/`pending`
  with no timeout (no staleness sweeper yet).

## 3. Required Evidence Before Claiming Ready

Run:

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
```

For UI migration, also run browser validation covering:

- Workbench Landing;
- Import -> Roles;
- Profile Build -> Profile Preview;
- Chat session -> Trace detail;
- explicit chat import confirmation.

The latest completed browser evidence is in
`docs/audit/ui-migration-evidence-pack.md`.
