# packages/deepagent-runtime

Status: Task 15 Persona Chat profile read tool bindings.

## Code Files

- `src/index.ts`: Persona Chat profile read tool binding helpers, registered surface validation, input parsing, and read-tool dispatch.
- `src/profile-read-tools.test.ts`: runtime tests for registered read-only surfaces, contract parser dispatch, and invalid input rejection.

## Implemented Business Logic

- `createPersonaChatProfileReadTools` wraps a Postgres-backed reader with registered `profile.read.*` tool surfaces for Persona Chat.
- Profile read bindings validate inputs through contracts-owned schemas and parse every output as `ProfileReadToolOutput`.
- Runtime binding rejects unregistered or non-read surfaces and verifies ordinary Persona Chat can call the tools with `dbWritePermission = none`.
- Reply-status toolcall enforcement, final reply provider calls, and chat trace adapters begin in later slices.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/provider-surface`.
- Target boundary: toolcall orchestration only; product truth remains in Postgres-backed repositories.

## Consumers

- Current consumers: root `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/api`, `apps/worker`, Persona Chat orchestration, and trace adapters.
