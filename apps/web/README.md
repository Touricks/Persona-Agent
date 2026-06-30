# apps/web

Status: Task 19 Next.js/MUI web shell with Trace Console read-only overview.

## Code Files

- `app/layout.tsx`: root App Router document layout and metadata.
- `app/page.tsx`: workspace route with product-surface navigation and a first-run create-workspace action backed by `POST /api/workspaces`.
- `app/import/page.tsx`: workbench Import route for Feishu text and canonical JSONL source import.
- `app/api/workspaces/route.ts`: same-origin Next proxy for Product API workspace creation.
- `app/api/workspaces/[workspaceId]/sources/route.ts`: same-origin Next proxy for Product API source imports.
- `app/roles/page.tsx`: read-only role registry shell route.
- `app/profile/page.tsx`: read-only profile review shell route.
- `app/chat/page.tsx`: read-only Persona Chat shell route.
- `app/trace/page.tsx`: read-only Trace Console shell route.
- `app/workspaces/[workspaceId]/trace/page.tsx`: workspace-scoped Trace Console page backed by Product API read models.
- `app/globals.css`: global document and base link styles.
- `src/index.ts`: public exports for shell code.
- `src/import/ImportConversationPage.tsx`: client-rendered MUI Import workflow with upload, paste, loading, success, validation, dependency, and failure states.
- `src/import/ImportConversationPage.test.tsx`: server-rendered React tests for Import entry, form, result, dependency error, and Trace non-import surface.
- `src/import/import-api-proxy.ts`: server-side Next route proxy helper for forwarding same-origin JSON POSTs to the Fastify Product API.
- `src/import/import-client.ts`: contract-backed import payload, workspace creation, API submission, response parsing, and error-state helpers.
- `src/import/import-client.test.ts`: Vitest coverage for import payload submission, API dependency error mapping, and client validation.
- `src/shell/AppShell.tsx`: shared MUI app frame, navigation, and mobile route controls.
- `src/shell/read-model.ts`: read-only shell route, role, profile, and chat selectors.
- `src/shell/theme.ts`: MUI theme tokens for the operational shell.
- `src/trace/TraceConsoleWorkspaceView.tsx`: client-rendered MUI view for contract-validated Trace Console overview data.
- `src/trace/trace-console-client.ts`: server-side fetch client for `GET /api/workspaces/:workspaceId/trace`.
- `src/trace/trace-console-client.test.ts`: Vitest coverage for the default Fastify Product API base URL used by workspace Trace pages.
- `next.config.mjs`: Next.js config with typed routes.
- `next-env.d.ts`: Next.js generated type references.

## Implemented Business Logic

- Defines the first workspace shell for PersonaMemory v10.
- Provides App Router pages for workspace, import, roles, profile, chat, and Trace Console.
- The Workspace page can create a durable workspace before import, displays the created workspace id, and links into `/import?workspaceId=...`.
- Adds `/import` as the product import surface. It creates a real workspace through `POST /api/workspaces` by default, or submits to an existing workspace id when selected.
- Supports Feishu text and canonical JSONL using the current `sourceFormat` enum values: `feishu_text` and `canonical_jsonl`.
- Submits source import payloads to `POST /api/workspaces/:workspaceId/sources` through same-origin Next proxy routes, which forward to the Fastify Product API.
- Shows loading, success metadata, Zod/API validation failures, `API_DEPENDENCY_MISSING`, import failures, and an empty result state.
- On success, shows `sourceDocumentId`, filename, parse status, message count, source speaker count, quality summary, and a next-action panel linking to workspace-scoped Trace and Speaker Binding.
- Uses read-only shell selectors for route state so browser pages do not create product DTOs.
- Keeps role/profile/chat surfaces display-only until API-backed read models and runtime workflows are implemented in later slices.
- Adds `/workspaces/[workspaceId]/trace` as a data-backed read-only overview for imports, profile builds, Persona Chat sessions, queues, workers, and trace issues.
- Validates Trace Console API responses with `@persona-memory/contracts` before rendering persisted read models.
- Avoids `/test` routes and keeps Trace Console read-only.

## Dependencies

- `@persona-memory/contracts` for Trace Console response validation.
- `next`, `react`, and `react-dom` for the App Router runtime.
- `@mui/material`, `@mui/icons-material`, `@emotion/react`, and `@emotion/styled` for the UI shell.
- `@types/react` and `@types/react-dom` for TSX typechecking.

## Consumers

- Root `pnpm web:check` runs `next build` for this module.
- Root `pnpm typecheck` and `pnpm lint` include this module.
- Root `pnpm test` includes the import client and render tests.
- The Product API `POST /api/workspaces` and `POST /api/workspaces/:workspaceId/sources` endpoints supply the Import page through same-origin proxy routes.
- The Product API `GET /api/workspaces/:workspaceId/trace` endpoint supplies the workspace Trace Console page.
- Future product UI slices will add source import, role binding, profile build, Persona Chat runtime, and deeper Trace Console detail pages on this shell.

## Local Import Workflow

1. Start dependencies with `docker compose up -d postgres redis minio`, then initialize MinIO with `docker compose --profile setup up minio-init`.
2. Apply migrations with `npx -y pnpm@9.15.4 db:migrate`.
3. Start the API with `npx -y pnpm@9.15.4 --filter @persona-memory/api dev`.
4. Start web with `npx -y pnpm@9.15.4 dev:web`.
5. Open `http://127.0.0.1:3000/import`, upload or paste a Feishu text transcript, and submit. The default flow creates a workspace first and then imports the source.
