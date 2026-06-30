# Tasks: Next.js/MUI Web Shell

**Input**: Design documents from `specs/007-nextjs-mui-web-shell/`

**Prerequisites**: `plan.md`, `spec.md`, `data-model.md`

**Tests**: Required by Task 7 acceptance: Next.js build, root validation, no `/test` route, no manual DTO builder, and no free custom text input.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Phase 1: Setup

**Purpose**: Add web runtime dependencies, scripts, and Next.js configuration.

- [X] T001 Add Next.js, React, MUI, Emotion, and icon dependencies in `apps/web/package.json`
- [X] T002 Add `web:check` script in `apps/web/package.json` and root `package.json`
- [X] T003 Create Next.js type/config files in `apps/web/next-env.d.ts` and `apps/web/next.config.mjs`
- [X] T004 Create global stylesheet in `apps/web/app/globals.css`

---

## Phase 2: Foundational

**Purpose**: Create shell read-model and MUI theme surfaces before routes.

- [X] T005 Create read-only shell selectors in `apps/web/src/shell/read-model.ts`
- [X] T006 Create MUI theme in `apps/web/src/shell/theme.ts`
- [X] T007 Create reusable app shell component in `apps/web/src/shell/AppShell.tsx`
- [X] T008 Update `apps/web/src/index.ts` exports for the shell surface

**Checkpoint**: Shared shell code is ready for route pages.

---

## Phase 3: User Story 1 - Open the Workspace Shell (Priority: P1)

**Goal**: Render the root workspace shell with stable navigation.

**Independent Test**: `pnpm web:check` compiles the root route and navigation without backend calls.

### Implementation for User Story 1

- [X] T009 [US1] Implement App Router layout in `apps/web/app/layout.tsx`
- [X] T010 [US1] Implement root workspace route in `apps/web/app/page.tsx`
- [X] T011 [US1] Verify shell navigation has no `/test` route in `apps/web`

**Checkpoint**: Root web route renders the workspace shell.

---

## Phase 4: User Story 2 - Inspect Role and Profile Surfaces (Priority: P1)

**Goal**: Render read-only role and profile routes prepared for backend read models.

**Independent Test**: `pnpm web:check` compiles role/profile routes and scans show no DTO builder.

### Implementation for User Story 2

- [X] T012 [US2] Implement role route in `apps/web/app/roles/page.tsx`
- [X] T013 [US2] Implement profile route in `apps/web/app/profile/page.tsx`
- [X] T014 [US2] Verify role/profile routes use shell selectors instead of manual DTO construction in `apps/web`

**Checkpoint**: Role and profile routes render read-only shell state.

---

## Phase 5: User Story 3 - Open the Persona Chat Route (Priority: P1)

**Goal**: Render a read-only Persona Chat route prepared for profile-tool and reply-status runtime slices.

**Independent Test**: `pnpm web:check` compiles chat route and scans show no custom text input.

### Implementation for User Story 3

- [X] T015 [US3] Implement chat route in `apps/web/app/chat/page.tsx`
- [X] T016 [US3] Verify chat route does not execute provider calls or include free custom text input in `apps/web`

**Checkpoint**: Chat route renders read-only shell state only.

---

## Phase 6: Polish & Validation

**Purpose**: Validate the full Task 7 slice and record completion.

- [X] T017 Update `apps/web/README.md` with files, logic, dependencies, and consumers
- [X] T018 Run `pnpm install --frozen-lockfile`, `pnpm web:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, and `git diff --check`
- [X] T019 Run scans for TODO/FIXME/stub/placeholder/mock/fake/dummy, `/test`, manual DTO builders, and free custom text inputs in `apps/web`
- [X] T020 Run architecture-migration readiness check for the Task 7 architecture/doc boundary
- [X] T021 Write Task 7 summary in `docs/logs/task_summary/007-nextjs-mui-web-shell.md`
- [X] T022 Commit Task 7 changes after validation passes

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 Setup has no dependencies.
- Phase 2 Foundational depends on Phase 1.
- User Story 1 depends on foundational shell code.
- User Story 2 depends on foundational shell code.
- User Story 3 depends on foundational shell code.
- Polish depends on all desired user stories being complete.

### User Story Dependencies

- **US1**: Can start after foundational shell code exists.
- **US2**: Can start after foundational shell code exists.
- **US3**: Can start after foundational shell code exists.

### Parallel Opportunities

- Theme and read-model code can be drafted in parallel.
- Role, profile, and chat route pages can be implemented in parallel once the app shell exists.
- README and validation summary can be updated after route files stabilize.

## Implementation Strategy

### MVP First

1. Add dependencies, scripts, and Next.js config.
2. Build read-only shell selectors, MUI theme, and shared layout.
3. Add root workspace route.
4. Add role, profile, and chat routes.
5. Validate no `/test`, no manual DTO builder, no free custom text input, and no provider execution.
