## Source Of Truth

Feishu input examples and external API calling examples live under `docs/reference/`. Read the relevant reference files before editing ingestion, parser, provider, or API-call behavior.

## External Provider Gate

Before starting implementation tasks, inspect the active `.env.local` provider settings and test every referenced external model endpoint. At minimum, provider-backed work must verify `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and`TEXT_API_KEY` when present or required. If any required provider is missing, unhealthy, unauthorized, or unreachable, pause implementation and ask the user for help instead of silently using mocks.

## Module README Discipline

Every direct module under `apps/` and `packages/` must maintain a local `README.md` that lists current code files, implemented business logic, dependencies, and consumers. After editing code under a module, verify that module's README is current and update it in the same change when inventory,behavior, dependencies, or consumers changed.

Every direct typescript source file under `apps/` and `packages/` must maintain a comment at the beginning of codes AND at the begining of each function. Reference docs/reference/comment_example.py as example.

## Testing policy
Ideally, the ONLY place that user need to fill free custom text input is `asking question to agent`. Workspace, person, source, binding, commit, snapshot, document, and trace state must come from existing data modules, backend read models, selectors, or read-only trace views. Consequence: Use playwright to validate the UX flow, whenever user needs to fill a free custom input instead of specific form beyond this place, append a specific reason to docs/logs/logs.md, or fix it if you find it is a mistake.

## Browser Testing Policy

For UI-facing work, browser validation is part of the definition of done. This applies when editing or diagnosing `apps/web`, Next proxy routes, Fastify API routes used by the web app, or workspace flows such as Import, Roles, Profile Build, Profile Preview, Persona Chat, and Trace.

Use this escalation order:

1. Prefer Codex in-app browser via `browser:control-in-app-browser` for localhost pages, the current in-app browser tab, clicks, visible state, screenshots, and console/page errors.
2. Use Playwright or existing browser scripts when the check should be repeatable or headless, such as hydration checks or route smoke tests.
3. Use `computer-use` only when the task requires operating the user's actual Chrome UI and the in-app browser or Playwright cannot cover it.
4. Use `web-access` last for Chrome/CDP browser access that needs real Chrome state, login/session state, browser history, or fallback browser control.

For click/API failures shown in the UI, verify the full runtime path before reporting done:

- browser page state and visible error;
- same-origin Next proxy request when applicable;
- Product API route directly, using OpenAPI/curl when useful;
- service restart state when the route exists in code but not in the running process.

Do not treat unit tests, static inspection, or curl-only checks as sufficient evidence for UI behavior. If browser validation is skipped or blocked, state the reason and the fallback evidence in the final report.

## Postman API Testing Policy

For Product API, Next proxy, or API-backed workflow changes, Postman smoke coverage is part of the implementation checklist. This is especially required for Persona Chat, Profile Build, Import, Roles, Trace, and workspace lifecycle routes.

Use `docs/logs/postman/root.json` only as the baseline template. Do not edit `root.json` directly for module-specific or feature-specific additions. Instead:

1. Copy `docs/logs/postman/root.json` to `docs/logs/postman/version/{YYYYMMDDHHmm}-{summary}.json`.
2. Add the implemented module's API smoke cases to the copied versioned collection.
3. Keep collection variables generic, such as `baseUrl`, `workspaceId`, `sessionId`, `sourceDocumentId`, `profileBuildRunId`, and role ids.
4. Do not store provider keys, bearer tokens, DB URLs, Redis URLs, raw source text, or other secrets in Postman files.
5. When the implemented feature is Persona Chat, include Postman cases for every implemented chat API path, including success paths and expected typed error envelopes.

Postman checks complement, but do not replace, automated tests, browser validation, OpenAPI/curl checks, or provider readiness checks.

## Core Documentation Policy

`docs/core/` is the developer- and judge-facing architecture package. Regenerate or update it from the current source package under `docs/persona_memory_v10/`; do not treat `docs/core/` as an independent product source or let it drift from PersonaMemory v10.

When preparing UI migration, demos, judging material, or implementation handoff docs:

1. Read the relevant `docs/persona_memory_v10/product`, `docs/persona_memory_v10/architecture`, ADR, prompt, and task summary sources first.
2. Update `docs/core/` as a readable synthesis for developers and evaluators, using clear module boundaries, route maps, contracts, runtime flows, UI state, and validation evidence.
3. Keep detailed historical prompts and raw task logs in their original locations; summarize only durable, current facts into `docs/core/`.
4. Add or update a migration/readiness report under `docs/core/migration/` that records source coverage and any remaining follow-up.
5. Do not hand-edit `docs/core/` as the product source of truth; refresh it from `docs/persona_memory_v10/` when core handoff docs, UI migration docs, or judging materials are requested.

## MUI MCP
- Use `npx -y @mui/mcp@latest` to initial mui mcp service.
- For new or materially changed MUI UI surfaces, query MUI docs through the configured
STDIO MUI MCP before custom controls. Reference docs, make decision, then implement
accessible MUI-compatible controls and states.

## PRD update rules
- When user want codex to add some features, no matter the reason, check if the features summary included in docs/persona_memory_v10/architecture/. If not, with skill speckit-plan, design a document and append it under the folder.

Then for each feature:
- Read exactly the relevant PRD section and matching architecture file.
- Create subtask list for each task with $speckit-tasks
- Implement tasks with guidence $speckit-implement.
- Run $architecture-migration. Update DTO, DB, Redis/worker, prompt/tool, and tests docs together when the slice touches them.
- End by reporting files changed, commands run, test results, and unresolved blockers.
- After each completed task, write docs/logs/task_summary/<task-id>-<slug>.md based on following template.
- After each completed tasks, commit to git after validation passes.

## Execution Plan template
- Here is a template below:
- For more detailed reference, read docs/persona_memory_v10/prompts/bulk-delete-06302016/s1.md
```
Read the current workspace implementation report and existing workspace module code.

Implement only this feature:

Current product state:

Feature goal:

Required backend scope:
1. Add or update Zod contracts:
2. Add API route:
3. Service behavior:
4. Repository behavior:

Required frontend scope:
1. Workbench Landing:
2. Confirmation dialog:
3. After success:
4. Error states:

Hard boundaries:

Tests required:
Backend:

Frontend:

Run:

Manual smoke:

Final report:
- Summary
- Contracts changed
- API route added
- Service/repository methods added
- UI files changed
- Tests run and results
- Manual smoke result
- Remaining risks
```

## Other User Preference

No mock final-chain gate:
- Final runtime UX/API/worker chain must not depend on hardcoded mock data, fake services, or in-memory happy-path shortcuts.
- Tests may mock only true system boundaries: external provider, time/randomness, filesystem when unavoidable.
- Do not mock internal modules, repositories, persona-core policies, API route handlers, or worker jobs.
- If external provider configuration is missing or unhealthy, pause provider-backed implementation and ask for user assistance instead of substituting mock responses.

Validation required before reporting done:
- Run provider availability check if the implemented slice touches provider-backed behavior.
- Run rg scans for TODO/FIXME/stub/placeholder/mock/fake/dummy in implementation files and explain any allowed test-only boundary mocks.
- Run pnpm typecheck, pnpm test, pnpm lint, and git diff --check.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for `Touricks/Persona-Agent`. See `docs/agents/issue-tracker.md`.

### Triage labels

The repo uses the default five-label triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single product-domain docs package under `docs/persona_memory_v10/`, with ADRs in `docs/persona_memory_v10/adr/`. See `docs/agents/domain.md`.

<!-- SPECKIT START -->
For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
at specs/033-chat-transcript-import-runtime-ui/plan.md
<!-- SPECKIT END -->
