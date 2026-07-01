# Architecture 13: Postman, Persona Chat Entry, and Local Model Call Traces

Status: implementation plan for 2026-07-01 slice

## 1. Purpose

This slice closes three practical gaps in the v10 workbench:

1. developers need a Postman collection for the current backend happy path;
2. users need Persona Chat to show chat-capable target roles and open a durable session;
3. developers need opt-in local JSONL traces for full external model call debugging while Trace Console remains redacted and product-safe.

## 2. Boundaries

This slice does not implement final Persona Chat reply generation, proactive messages, or agent-chat transcript import UI.

Local JSONL traces are not product truth. Postgres remains authoritative for `provider_traces`, `workflow_tool_calls`, `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, and `persona_chat_traces`.

## 3. Persona Chat Entry

The current Chat page is a static shell. It must become a workspace-scoped read surface that reuses Profile Preview availability:

- list target roles only;
- mark targets with active PersonaDocuments as chat-capable;
- show empty states for no targets or no active PersonaDocument;
- start a durable chat session through Product API;
- show the created session state from API response.

The API route should be:

```text
POST /api/workspaces/:workspaceId/persona-chat/sessions
```

The route must validate target ownership and active PersonaDocument availability before calling the existing chat session repository.

## 4. Local Model Call JSONL

Architecture 07 already defines:

```text
{PERSONA_LOCAL_WORKSPACE_DIR}/.persona/traces/model-calls.jsonl
```

This slice wires the Responses API provider boundary to append one local debug record per external call when `PERSONA_LOCAL_TRACE_ENABLED=true`.

Each record includes:

- timestamp;
- provider and surface ids;
- prompt/schema ids when known;
- model ref;
- request body without secrets;
- HTTP/provider status;
- response id when present;
- returned output content or redacted error;
- latency;
- outcome.

The logger must be best-effort and must not weaken DB-backed trace behavior.

## 5. Postman Collection

The Postman collection under `docs/logs/postman` should cover:

- system readiness;
- workspace create/list/get;
- source import;
- role/source speaker binding;
- profile build start and trace detail;
- profile preview read;
- Persona Chat session start;
- trace overview and detail reads.

Collection variables should carry ids between steps. The collection must not include secrets or local runtime ids as product truth.

## 6. Validation

Required gates:

```bash
npx -y pnpm@9.15.4 local:provider:check
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
npx -y pnpm@9.15.4 web:check
git diff --check
```

Also scan implementation files for `TODO|FIXME|stub|placeholder|mock|fake|dummy` and classify any test-only boundary fakes.
