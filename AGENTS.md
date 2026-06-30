## Source Of Truth

Feishu input examples and external API calling examples live under `docs/reference/`. Read the relevant reference files before editing ingestion, parser, provider, or API-call behavior.

## External Provider Gate

Before starting implementation tasks, inspect the active `.env.local` provider settings and test every referenced external model endpoint. At minimum, provider-backed work must verify `TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, and
`TEXT_API_KEY` when present or required. If any required provider is missing, unhealthy, unauthorized, or unreachable, pause implementation and ask the user for help instead of silently using mocks.

## Module README Discipline

Every direct module under `apps/` and `packages/` must maintain a local `README.md` that lists current code files, implemented business logic, dependencies, and consumers. After editing code under a module, verify that module's README is current and update it in the same change when inventory,behavior, dependencies, or consumers changed.

Every direct typescript source file under `apps/` and `packages/` must maintain a comment at the beginning of codes AND at the begining of each function. Reference docs/reference/comment_example.py as example.

## MUI Documentation MCP

When a task involves Material UI or MUI X components, first query the configured MUI MCP server instead of relying on memory or generic web search.

Connection:
- MCP server: `mui_mcp`
- Transport: stdio
- Command: `npx -y @mui/mcp@latest`

Usage workflow:
1. Use `tools/list` to confirm the server exposes `useMuiDocs` and `fetchDocs`.
2. For any MUI-related implementation question, call `useMuiDocs` first with the most relevant package docs URL from the tool description, such as `@mui/material`, `@mui/icons-material`, `@mui/x-data-grid`, or `@mui/x-date-pickers`.
3. Inspect the returned `llms.txt` index and select the specific documentation page URLs needed for the task.
4. Call `fetchDocs` with those specific URLs before deciding component APIs, props, patterns, accessibility behavior, or integration details.
5. Prefer the fetched docs over model memory. If the docs do not cover the task, state the gap and fall back to local codebase patterns.

Do not invent MUI APIs from memory when the MUI MCP is available.

## Testing policy
Ideally, the ONLY place that user need to fill free custom text input is `asking question to agent`. Workspace, person, source, binding, commit, snapshot, document, and trace state must come from existing data modules, backend read models, selectors, or read-only trace views. Consequence: Use playwright to validate the UX flow, whenever user needs to fill a free custom input instead of specific form beyond this place, append a specific reason to docs/logs/logs.md, or fix it if you find it is a mistake.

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

<!-- SPECKIT START -->
For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
<!-- SPECKIT END -->
