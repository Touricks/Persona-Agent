# PersonaMemory Postman Collections

This directory stores developer Postman collections for local API smoke tests.

## Files

- `root.json`: current smoke authority for workspace creation, canonical JSONL source import, speaker binding, Profile Build start/status, Profile Preview, Persona Chat session start, and canonical workspace model-call Trace list/detail.
- `version/`: dated, immutable feature snapshots copied from the root collection at that time. They are historical acceptance evidence, not current route authority; older snapshots may intentionally call APIs later retired by a clean cutover.
- `version/202607011847-chat-session-message-api.json`: Task 41 copy with Persona Chat session list/detail, message list/send, and response-status smoke cases.
- `version/202607012301-ui-migration-phase5-chat-import.json`: UI Migration Phase 5 copy with Persona Chat landing/session/message/status, chat trace detail, and explicit transcript import smoke cases.
- `version/202607012321-ui-migration-phase6-trace-console.json`: UI Migration Phase 6 copy with Trace overview, Profile Build trace detail, Persona Chat session trace detail, and Persona Chat message trace detail smoke cases.
- `version/202607030128-chat-langchain-runtime.json`: Chat module Phase 5 copy with default LangChain runtime happy path, clarification envelope, missing-profile typed envelope, history-tool trace read, and cross-session typed error smoke cases.
- `version/202607031352-e2-profile-build-eval.json`: E2 Profile Build eval copy with health, workspace setup, source import, speaker binding, Profile Build start, Profile Build trace detail, Profile Preview, chat session gate, and trace overview smoke cases.
- `version/202607092200-profile-build-single-flight.json`: Profile Build single-flight copy adding a second `Start Profile Build (conflict 409)` case that asserts the `PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT` 409 envelope when a workspace already has a queued/running run.
- `version/202607100912-chat-message-format-unification.json`: 084 chat message-format unification smoke. Authenticates, starts a session on an already-active target role, sends a message, polls to `completed`, and asserts the send response and message list against the `user|assistant|system|tool` sender vocabulary, the `chat|trace` channel, and the `text|tool_use|tool_result` content union (assistant chat reply is text-content; a trace-channel `tool_result` row exists under the LangChain runtime; no `persona_agent` value survives), plus a `CHAT_SESSION_NOT_FOUND` typed error. `authEmail`, `authPassword`, `workspaceId`, and `targetRoleId` are supplied at run time via `newman --env-var` (never stored in the file).

## How To Run

1. Start the local stack with API, worker, Postgres, Redis, and object storage.
2. Import `root.json` into Postman.
3. Confirm the collection variable `baseUrl` points to the Product API, normally `http://127.0.0.1:8787`.
4. Run folders in order from `01 System` through `04 Profile Build Preview Chat Trace`.

No provider API key, bearer token, or local secret belongs in these collection files.
