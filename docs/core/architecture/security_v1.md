# Security And Privacy Architecture

Status: Accepted synthesis
Owner: Security and product maintainers
Last Updated: 2026-07-01
Applies To: Conversation sources, provider calls, local traces, UI copy
Depends On: `docs/core/product/PRD_v10.md`, `architecture/07-trace-console-local-workspaces.md`, `11-technical-stack-and-preflight.md`
Blocks: UI migration and provider-backed changes
Decision State: Accepted

## 1. Executive Summary

PersonaMemory handles uploaded conversations and derived profile memory. UI and
runtime work must prevent raw source leakage, provider secret leakage, simulated
identity claims, and accidental long-term memory writes.

## 2. Current Reality

Current safeguards:

- provider keys are checked without printing secret values;
- Postman collections must not store secrets;
- local model-call JSONL redacts secret-shaped fields;
- Trace Console is read-only;
- Profile Preview strips raw quote-bearing fields;
- source retention can discard/redact canonical text after successful merge;
- Persona Chat import is explicit and policy-gated.

New external data flow (2026-07-06, ADR-018 Addendum): chat memory RAG sends
memory-record text to the Byte Ark embedding endpoint (`EMBEDDING_*`) to build
vectors in local Qdrant. This is an outbound flow of derived memory text (not
raw source files); it shares the provider-secret rules above, vectors never
enter the PersonaDocument hash, and the Qdrant index is rebuildable local
infrastructure, not product truth.

## 3. Target State

UI migration must include clear copy:

- Persona Agent is not the real person.
- Profile memory is source-grounded and not psychological diagnosis.
- Raw original conversation content is not retained as long-term product data by default.
- Trace is audit state, not an editing surface.
- Explicit chat transcript import updates memory only after confirmation.

## 4. Contracts / Interfaces

Do not expose:

- provider API keys;
- bearer tokens;
- DB URLs;
- Redis URLs;
- raw source text in long-term preview surfaces;
- unredacted provider request/response payloads in product UI.

## 5. Implementation Slices

- Keep safety copy near Profile Preview and Chat import.
- Keep Trace Console technical but read-only.
- Keep source retention status visible.
- Avoid showing raw conversation excerpts outside retention-approved audit surfaces.

## 6. Acceptance Tests

- Raw source text absent from Profile Preview.
- Chat import requires explicit confirmation.
- Postman files contain no secrets.
- Provider logs redact authorization and key-shaped fields.

## 7. Open Decisions

- Exact P1 user-facing consent language for imported third-party conversations.
- Whether local trace artifacts get a UI badge in developer mode.

## 8. Related Docs

- `docs/core/architecture/techstack/06-versioning-retention-restore.md`
- `docs/core/architecture/techstack/07-trace-console-local-workspaces.md`
- `docs/core/decisions/ADR-007-trace-console-read-only.md`
