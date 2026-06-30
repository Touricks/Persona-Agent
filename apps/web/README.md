# apps/web

Status: Task 19 Next.js/MUI web shell with Trace Console read-only overview.

## Code Files

- `app/layout.tsx`: root App Router document layout and metadata.
- `app/page.tsx`: workspace route with product-surface navigation.
- `app/roles/page.tsx`: read-only role registry shell route.
- `app/profile/page.tsx`: read-only profile review shell route.
- `app/chat/page.tsx`: read-only Persona Chat shell route.
- `app/trace/page.tsx`: read-only Trace Console shell route.
- `app/workspaces/[workspaceId]/trace/page.tsx`: workspace-scoped Trace Console page backed by Product API read models.
- `app/globals.css`: global document and base link styles.
- `src/index.ts`: public exports for shell code.
- `src/shell/AppShell.tsx`: shared MUI app frame, navigation, and mobile route controls.
- `src/shell/read-model.ts`: read-only shell route, role, profile, and chat selectors.
- `src/shell/theme.ts`: MUI theme tokens for the operational shell.
- `src/trace/TraceConsoleWorkspaceView.tsx`: client-rendered MUI view for contract-validated Trace Console overview data.
- `src/trace/trace-console-client.ts`: server-side fetch client for `GET /api/workspaces/:workspaceId/trace`.
- `next.config.mjs`: Next.js config with typed routes.
- `next-env.d.ts`: Next.js generated type references.

## Implemented Business Logic

- Defines the first workspace shell for PersonaMemory v10.
- Provides App Router pages for workspace, roles, profile, chat, and Trace Console.
- Uses read-only shell selectors for route state so browser pages do not create product DTOs.
- Keeps role/profile/chat surfaces display-only until API-backed read models and runtime workflows are implemented in later slices.
- Adds `/workspaces/[workspaceId]/trace` as a data-backed read-only overview for imports, profile builds, Persona Chat sessions, queues, workers, and trace issues.
- Validates Trace Console API responses with `@persona-memory/contracts` before rendering persisted read models.
- Avoids `/test` routes and free custom text input in this slice.

## Dependencies

- `@persona-memory/contracts` for Trace Console response validation.
- `next`, `react`, and `react-dom` for the App Router runtime.
- `@mui/material`, `@mui/icons-material`, `@emotion/react`, and `@emotion/styled` for the UI shell.
- `@types/react` and `@types/react-dom` for TSX typechecking.

## Consumers

- Root `pnpm web:check` runs `next build` for this module.
- Root `pnpm typecheck` and `pnpm lint` include this module.
- The Product API `GET /api/workspaces/:workspaceId/trace` endpoint supplies the workspace Trace Console page.
- Future product UI slices will add source import, role binding, profile build, Persona Chat runtime, and deeper Trace Console detail pages on this shell.
