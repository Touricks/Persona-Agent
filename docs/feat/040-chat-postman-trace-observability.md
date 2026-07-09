---
type: feat
scope: chat
layers: [api,db,testing]
status: completed
date: 2026-07-01
---

# Task 040 Summary: Postman, Persona Chat Entry, and Local Model Call Traces

Date: 2026-07-01

## Scope

Implemented the `specs/029-postman-chat-trace-observability` slice:

- Postman collection for the current backend main flow.
- Data-backed Persona Chat entry that discovers target roles with active PersonaDocuments and starts durable chat session metadata.
- Opt-in local JSONL trace output for external Responses API model calls.

This task does not implement Persona Chat reply generation, proactive messages, or new Profile Build merge behavior.

## Persona Chat Entry

- Added `StartPersonaChatSessionRequest` and `StartPersonaChatSessionResponse` contracts.
- Added `POST /api/workspaces/:workspaceId/persona-chat/sessions`.
- The API gates session creation on target role existence and active PersonaDocument availability.
- The web Chat route now loads Profile Preview target-role availability and starts a session only for active target profiles.
- Context roles are not listed as PersonaDocument owners; target roles without active PersonaDocuments remain visible as unavailable states rather than fake chat instances.

## Local Model Call JSONL

- Added `apps/worker/src/local-model-call-trace.ts`.
- When `PERSONA_LOCAL_TRACE_ENABLED=true`, the worker writes model-call JSONL records to:

```text
{PERSONA_LOCAL_WORKSPACE_DIR}/.persona/traces/model-calls.jsonl
```

- Records include provider/surface/prompt/schema metadata, request body, response body, HTTP/provider status, response id, duration, and sanitized errors.
- Secret-shaped fields such as authorization headers, API keys, tokens, secrets, and passwords are recursively redacted.
- Local JSONL is developer observability only; Postgres remains product truth for provider traces, workflow tool calls, verification rows, chat sessions, and Trace Console.

## Postman

- Added `docs/logs/postman/persona-memory-main-flow.postman_collection.json`.
- Added `docs/logs/postman/README.md`.
- The collection covers system readiness, workspace create/list/get, canonical JSONL source import, source speaker binding, Profile Build start, Profile Build trace detail, Profile Preview, Persona Chat session start, and Trace overview.
- The collection uses collection variables for runtime ids and stores no provider secrets.

## Validation

- `npx -y pnpm@9.15.4 local:provider:check`: pass, `provider_http=200`, `provider_status=completed`.
- `npx -y pnpm@9.15.4 typecheck`: pass.
- `npx -y pnpm@9.15.4 test`: pass, 34 files and 210 tests.
- `npx -y pnpm@9.15.4 lint`: pass.
- `npx -y pnpm@9.15.4 web:check`: pass.
- `git diff --check`: pass.
- Postman JSON parse: pass.

## Drift Scan

- `TODO|FIXME|stub|placeholder|mock|fake|dummy`: acceptable test-only fetch/provider boundary mocks and pre-existing external-provider boundary fakes.
- `/test|manual DTO|manualDto|fixture builder`: acceptable API test assertion and documentation references; no new route or manual DTO UI.
- `TEXT_API_KEY|Authorization|Bearer|api[_-]?key|secret-key`: expected production provider header construction, config loading, redaction code, and test-only redaction fixtures; Postman collection contains no secrets.
- Local trace scan: expected implementation, tests, docs, and spec references only.

## Remaining Risks

- Persona Chat still starts session metadata only. Reply generation and chat transcript import UI remain future slices.
- The Postman Profile Build to Persona Chat step depends on the worker completing Profile Build merge/version save before session start can return `201`; otherwise the collection correctly accepts `400 PERSONA_CHAT_TARGET_NOT_READY`.
