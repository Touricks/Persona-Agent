# Quickstart: Persona Chat Response Worker Orchestrator

## Prerequisites

1. `.env.local` contains provider settings without printing secrets:
   - `TEXT_BASE_URL`
   - `TEXT_ENDPOINT_ID`
   - `TEXT_API_KEY`
2. Local Postgres and Redis are running.
3. The workspace has at least one target role with an active PersonaDocument.

## Provider Readiness

```bash
npx -y pnpm@9.15.4 local:provider:check
```

Expected:

- HTTP status is 200.
- Provider response status is `completed`.
- Output text length is present.
- No provider key is printed.

## Automated Validation

```bash
npx -y pnpm@9.15.4 test -- apps/worker/src/queue-runtime.test.ts
npx -y pnpm@9.15.4 test -- packages/deepagent-runtime/src/persona-chat-orchestrator.test.ts
npx -y pnpm@9.15.4 test -- packages/db/src/persona-chat-trace-repository.test.ts
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

Expected:

- The `chat-response` worker is registered in dev-worker startup tests.
- Duplicate delivery creates one reply.
- Provider schema rejection is final validation.
- Ordinary chat does not create PersonaVersionCommit rows or move PersonaHead.

## Manual Smoke

1. Start runtime:

```bash
npx -y pnpm@9.15.4 local:test:restart
```

2. Open a workspace chat session in the browser.
3. Send a message answerable from active profile memory.
4. Wait for worker completion or refresh the session page.
5. Confirm one `persona_agent` reply appears.
6. Confirm response status becomes `completed`.
7. Confirm trace/tool rows contain profile retrieval, reply-status, and final provider steps.
8. Send an ambiguous message.
9. Confirm the reply asks one clarification question.
10. Send a missing-profile question.
11. Confirm the reply states memory is insufficient.
12. Confirm no PersonaDocument or PersonaHead changed as part of ordinary chat.
