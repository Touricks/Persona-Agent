# apps/web

Status: Task 7 Next.js/MUI web shell.

## Code Files

- `app/layout.tsx`: root App Router document layout and metadata.
- `app/page.tsx`: workspace route with product-surface navigation.
- `app/roles/page.tsx`: read-only role registry shell route.
- `app/profile/page.tsx`: read-only profile review shell route.
- `app/chat/page.tsx`: read-only Persona Chat shell route.
- `app/globals.css`: global document and base link styles.
- `src/index.ts`: public exports for shell code.
- `src/shell/AppShell.tsx`: shared MUI app frame, navigation, and mobile route controls.
- `src/shell/read-model.ts`: read-only shell route, role, profile, and chat selectors.
- `src/shell/theme.ts`: MUI theme tokens for the operational shell.
- `next.config.mjs`: Next.js config with typed routes.
- `next-env.d.ts`: Next.js generated type references.

## Implemented Business Logic

- Defines the first workspace shell for PersonaMemory v10.
- Provides App Router pages for workspace, roles, profile, and chat.
- Uses read-only shell selectors for route state so browser pages do not create product DTOs.
- Keeps role/profile/chat surfaces display-only until API-backed read models and runtime workflows are implemented in later slices.
- Avoids `/test` routes and free custom text input in this slice.

## Dependencies

- `next`, `react`, and `react-dom` for the App Router runtime.
- `@mui/material`, `@mui/icons-material`, `@emotion/react`, and `@emotion/styled` for the UI shell.
- `@types/react` and `@types/react-dom` for TSX typechecking.

## Consumers

- Root `pnpm web:check` runs `next build` for this module.
- Root `pnpm typecheck` and `pnpm lint` include this module.
- Future product UI slices will add source import, role binding, profile build, Persona Chat runtime, and Trace Console pages on this shell.
