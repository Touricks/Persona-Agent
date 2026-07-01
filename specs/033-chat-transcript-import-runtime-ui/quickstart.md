# Quickstart: Persona Chat Transcript Import Runtime And UI

## Prerequisites

- Local Postgres/Redis/MinIO dependencies are running.
- API, Web, and Worker can be restarted with the repository local runtime scripts.
- A workspace exists with at least two target roles:
  - a Persona Agent target role with an active PersonaDocument for chat;
  - a separate user-owner target role for imported chat memory.

## Automated Validation

```sh
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check
```

Targeted checks:

```sh
npx -y pnpm@9.15.4 test -- apps/api/src/api.test.ts packages/db/src/agent-chat-transcript-import-repository.test.ts apps/web/src/chat/persona-chat-client.test.ts apps/web/src/chat/PersonaChatSessionPage.test.tsx apps/worker/src/queue-runtime.test.ts
```

## Runtime Smoke

1. Restart API/Web/Worker with the local runtime script.
2. Open `/workspaces/:workspaceId/chat/:sessionId`.
3. Ensure the session has at least one user message.
4. Click `Import this chat to memory`.
5. Confirm the dialog.
6. Verify the result shows:
   - `sourceKind = agent_chat_transcript`;
   - `sourceDocumentId`;
   - queued Profile Build run id;
   - link to Profile Build;
   - link to Trace.
7. Call the Product API route directly or through the Next proxy and verify it does not return `API_DEPENDENCY_MISSING`.
8. Verify long-term memory rows are not changed by ordinary chat send/reply; only explicit import creates source/profile-build workflow rows.
9. Open Trace Console and verify it has no chat import write button.

## Postman

Create a versioned collection by copying `docs/logs/postman/root.json` to:

```text
docs/logs/postman/version/{YYYYMMDDHHmm}-chat-transcript-import-runtime-ui.json
```

Add smoke cases for:

- Persona Chat session/message precondition reads.
- Chat transcript import success.
- Duplicate import idempotency.
- Expected typed error envelope for missing session or simulated target import.

Do not store provider keys, bearer tokens, DB URLs, Redis URLs, raw source text, or secrets.
