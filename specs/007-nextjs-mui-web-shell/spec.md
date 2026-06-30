# Feature Specification: Next.js/MUI Web Shell

**Feature Branch**: `007-nextjs-mui-web-shell`

**Created**: 2026-06-30

**Status**: Draft

**Input**: PersonaMemory v10 Task 7: implement the Next.js/MUI web shell from `docs/persona_memory_v10/architecture/00-system-overview.md`.

## User Scenarios & Testing

### User Story 1 - Open the Workspace Shell (Priority: P1)

Developers and early users can open the web app and see a workspace-oriented shell with stable navigation to product surfaces.

**Why this priority**: Later source import, role binding, profile, chat, and trace work need a consistent App Router/MUI frame before data-backed screens are added.

**Independent Test**: `next build` compiles the App Router shell and root route without backend calls or manual DTO construction.

**Acceptance Scenarios**:

1. **Given** the web app, **When** the root route is rendered, **Then** it shows a workspace dashboard surface with MUI layout primitives.
2. **Given** the shell navigation, **When** route links are inspected, **Then** they point to role, profile, and chat product routes without using `/test`.

---

### User Story 2 - Inspect Role and Profile Surfaces (Priority: P1)

Users can navigate to role and profile routes that are prepared for backend read models while remaining read-only in this foundation slice.

**Why this priority**: The PRD makes workspace roles, target/context/other policy, Persona Agent cards, and five-domain profiles central to the product lifecycle.

**Independent Test**: Static build and scans prove the routes render from local read-model selectors, not browser-side DTO builders or custom text inputs.

**Acceptance Scenarios**:

1. **Given** `/roles`, **When** the page renders, **Then** role lifecycle status is represented as read-only shell state.
2. **Given** `/profile`, **When** the page renders, **Then** five PersonaDocument domains are represented as read-only shell state.

---

### User Story 3 - Open the Persona Chat Route (Priority: P1)

Users can navigate to the Persona Chat route prepared for profile-grounded chat without executing provider calls or allowing arbitrary product-state entry.

**Why this priority**: Persona Chat is a core v10 validation target, but final runtime must wait for profile read tools and reply-status enforcement slices.

**Independent Test**: Static build and scans prove the chat route exists, avoids provider execution, and contains no free custom input in this slice.

**Acceptance Scenarios**:

1. **Given** `/chat`, **When** the page renders, **Then** it presents selected target/contact and reply-status surfaces as read-only shell state.
2. **Given** source scans, **When** web implementation files are inspected, **Then** no manual DTO synthesis, `/test` route, or custom text input is present.

### Edge Cases

- MUI MCP tools are configured in project instructions but not exposed in the current Codex tool session; implementation records this preflight gap and uses conservative MUI components.
- This slice does not execute provider-backed behavior; `TEXT_*` key presence is inspected but provider health is not required for a static shell.
- `AUTH_SECRET` is absent locally; authenticated web routes are not implemented in this slice.
- No workspace, source, role, commit, trace, or document state can be entered through browser free text in this slice.

## Requirements

### Functional Requirements

- **FR-001**: `apps/web` MUST use Next.js App Router, React, and MUI.
- **FR-002**: The root web route MUST provide a workspace shell with navigation to workspace, roles, profile, and chat surfaces.
- **FR-003**: Role, profile, and chat routes MUST exist as App Router pages.
- **FR-004**: UI state in this slice MUST come from read-model selectors or static shell navigation metadata, not from browser-side manual DTO builders.
- **FR-005**: The web shell MUST NOT define `/test` routes.
- **FR-006**: The web shell MUST NOT include free custom text input fields except future Persona Chat question input, which is out of scope for this slice.
- **FR-007**: `apps/web/README.md` MUST list current code files, implemented business logic, dependencies, and consumers.
- **FR-008**: Web TypeScript/TSX source files MUST include file-level comments and function-leading comments.

### Key Entities

- **WorkspaceShellRoute**: App Router route metadata for product surfaces.
- **ShellReadModel**: Read-only shell data selected for initial dashboard, role, profile, and chat surfaces.
- **RoleShellItem**: Read-only role lifecycle row prepared for future backend role read models.
- **ProfileDomainShellItem**: Read-only profile-domain row prepared for future PersonaDocument read models.
- **ChatShellState**: Read-only chat status surface prepared for profile-tool and reply-status slices.

## Success Criteria

### Measurable Outcomes

- **SC-001**: `pnpm web:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check` pass.
- **SC-002**: Scans show no `/test` App Router route, no manual DTO builder, and no free custom text input in `apps/web`.
- **SC-003**: `apps/web/README.md` accurately reflects the new files, dependencies, business logic, and consumers.

## Assumptions

- Task 7 may add Next.js, React, MUI, Emotion, and React type dependencies to the web workspace.
- Task 7 does not implement source upload, role binding mutation, profile build commands, provider calls, or Persona Chat message sending.
- Later web slices will replace shell selectors with API-backed read models without moving long-running workflows into Next.js.
