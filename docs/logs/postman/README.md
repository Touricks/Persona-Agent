# PersonaMemory Postman Collections

This directory stores developer Postman collections for local API smoke tests.

## Files

- `root.json`: workspace creation, canonical JSONL source import, speaker binding, Profile Build start, trace detail read, Profile Preview read, Persona Chat session start gate, and workspace Trace overview.
- `version/`: feature-specific smoke collections copied from `root.json` before adding module cases.
- `version/202607011847-chat-session-message-api.json`: Task 41 copy with Persona Chat session list/detail, message list/send, and response-status smoke cases.
- `version/202607012301-ui-migration-phase5-chat-import.json`: UI Migration Phase 5 copy with Persona Chat landing/session/message/status, chat trace detail, and explicit transcript import smoke cases.
- `version/202607012321-ui-migration-phase6-trace-console.json`: UI Migration Phase 6 copy with Trace overview, Profile Build trace detail, Persona Chat session trace detail, and Persona Chat message trace detail smoke cases.

## How To Run

1. Start the local stack with API, worker, Postgres, Redis, and object storage.
2. Import `root.json` into Postman.
3. Confirm the collection variable `baseUrl` points to the Product API, normally `http://127.0.0.1:8787`.
4. Run folders in order from `01 System` through `04 Profile Build Preview Chat Trace`.

No provider API key, bearer token, or local secret belongs in these collection files.
