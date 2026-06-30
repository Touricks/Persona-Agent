# packages/deepagent-runtime

Status: Task 16 Persona Chat profile read tools and reply-status enforcement.

## Code Files

- `src/index.ts`: Persona Chat profile read tool binding helpers, registered surface validation, input parsing, read-tool dispatch, reply-status policy assessment, final reply input gating, and status-free final output parsing.
- `src/profile-read-tools.test.ts`: runtime tests for registered read-only surfaces, contract parser dispatch, and invalid input rejection.
- `src/reply-status-enforcement.test.ts`: runtime tests for answered, clarification, insufficient-profile, status-before-final, and no model-authored status gates.

## Implemented Business Logic

- `createPersonaChatProfileReadTools` wraps a Postgres-backed reader with registered `profile.read.*` tool surfaces for Persona Chat.
- Profile read bindings validate inputs through contracts-owned schemas and parse every output as `ProfileReadToolOutput`.
- Runtime binding rejects unregistered or non-read surfaces and verifies ordinary Persona Chat can call the tools with `dbWritePermission = none`.
- `assessPersonaReplyStatus` implements the policy-owned `assess_persona_reply_status` tool branch for answered, clarification, and insufficient-profile outcomes.
- `buildPersonaReplyGenerateInput` refuses to assemble final reply provider input unless it receives a prior status tool result.
- `parsePersonaChatFinalOutput` parses final provider output through the status-free `PersonaChatFinalOutput` schema so model-authored `replyStatus` is rejected.
- Final reply provider calls and chat trace adapters begin in later slices.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/provider-surface`.
- Target boundary: toolcall orchestration only; product truth remains in Postgres-backed repositories.

## Consumers

- Current consumers: root `pnpm deepagent-runtime:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Future consumers: `apps/api`, `apps/worker`, Persona Chat orchestration, and trace adapters.
