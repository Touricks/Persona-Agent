# PersonaMemory Postman Collections

This directory stores developer Postman collections for local API smoke tests.

## Files

- `persona-memory-main-flow.postman_collection.json`: workspace creation, canonical JSONL source import, speaker binding, Profile Build start, trace detail read, Profile Preview read, Persona Chat session start gate, and workspace Trace overview.

## How To Run

1. Start the local stack with API, worker, Postgres, Redis, and object storage.
2. Import `persona-memory-main-flow.postman_collection.json` into Postman.
3. Confirm the collection variable `baseUrl` points to the Product API, normally `http://127.0.0.1:8787`.
4. Run folders in order from `01 System` through `04 Profile Build Preview Chat Trace`.

The Persona Chat session request intentionally accepts either `201` when the target already has an active PersonaDocument or `400 PERSONA_CHAT_TARGET_NOT_READY` before the Profile Build worker has completed merge/version save.

No provider API key, bearer token, or local secret belongs in these collection files.
