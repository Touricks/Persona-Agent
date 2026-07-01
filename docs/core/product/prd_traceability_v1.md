# PRD Traceability

Status: Accepted synthesis
Owner: Product, engineering, QA
Last Updated: 2026-07-01
Applies To: PersonaMemory v10 validation and demo readiness
Depends On: `docs/persona_memory_v10/product/PRD_v10.md`, `docs/logs/task_summary/`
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

## 2. Remaining Demo Risks

- The UI can still look too internal if raw IDs dominate primary cards.
- Date formatting must avoid hydration mismatch.
- Profile Build and Trace contain dense state; next UI migration should convert
  status details into readable progress and drill-down views.
- Persona Chat should not imply ordinary chat mutates long-term memory.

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
