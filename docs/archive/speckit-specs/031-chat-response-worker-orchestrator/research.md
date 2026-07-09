# Research: Persona Chat Response Worker Orchestrator

## Decision: Use a dedicated chat-response worker started by dev-worker

**Rationale**: `docs/persona_memory_v10/architecture/03-redis-worker-runtime.md` already registers `chat-response / generate_persona_chat_reply` with payload `{ workspaceId, sessionId, userMessageId }` and idempotency key `chat:{sessionId}:{userMessageId}`. Phase 1 already writes durable outbox intent for this queue. Starting the queue in `apps/worker/src/dev-worker.ts` preserves the queue registry instead of consolidating unrelated chat work into API request handling.

**Alternatives considered**:

- Generate replies synchronously in the POST message API: rejected because provider latency and retry behavior belong in the worker runtime.
- Consolidate into profile-build queue: rejected because ordinary chat is not a profile build workflow and must not write profile build/version state.

## Decision: Place PersonaChatOrchestrator in packages/deepagent-runtime

**Rationale**: Existing read-tool bindings, `assessPersonaReplyStatus()`, final input enforcement, and final output parsing already live in `packages/deepagent-runtime/src/index.ts`. Keeping the orchestrator there allows tests to prove read/status/provider ordering without depending on BullMQ.

**Alternatives considered**:

- Place the orchestrator in `apps/worker`: rejected because then policy and read-tool orchestration would be worker-local and less reusable.
- Place the orchestrator in `apps/api`: rejected because chat reply generation is asynchronous worker behavior.

## Decision: Add a worker-owned Persona Chat reply provider boundary

**Rationale**: `docs/reference/responseAPI_example/POST.md` defines the project Responses API contract. `apps/worker/src/profile-extraction-provider.ts` already implements the same external boundary shape, including JSON-schema output, `store: false`, non-streaming calls, timeout, redacted local trace, and parsing `output[].content[].text` when `output_text` is null. Persona Chat needs the same transport pattern but separate request/response names, surface id, prompt/schema ids, and parser.

**Alternatives considered**:

- Reuse `ResponsesProfileExtractionProvider.generateProfileExtraction()`: rejected because it would blur provider surface metadata and error naming.
- Inline `fetch()` in the handler: rejected because worker handlers must call services and provider boundaries, not own transport details.

## Decision: Persist reply for an existing user message through a repository method

**Rationale**: Phase 1's `recordPersonaChatTurn()` creates a new user message and reply together, but Phase 2 starts from an already persisted user message. A new repository method should atomically check existing reply/trace state, insert tool calls, insert the persona reply, insert trace, and return an idempotent result.

**Alternatives considered**:

- Reusing `recordPersonaChatTurn()` by passing user text again: rejected because duplicate user messages violate the Phase 1 API invariant.
- Keeping reply truth in worker memory: rejected because Postgres is durable product truth.

## Decision: Treat provider schema failure as final validation

**Rationale**: Provider transport failures may be retryable, but a completed provider response that fails the status-free final output parser is not safe to retry blindly as product truth. It must not create a reply or profile memory.

**Alternatives considered**:

- Persist a best-effort fallback reply: rejected by the no-mock/no-static-final-chain gate.
- Let the model assign a new status: rejected because status is tool-owned.

## Decision: Keep frontend changes minimal in Phase 2

**Rationale**: Phase 2 must not implement Trace Console detail UI. The chat page already shows pending statuses and persisted replies on refetch. If persistence returns failed status, the page may show that status using existing response-status reads.

**Alternatives considered**:

- Add message-level Trace links now: deferred to Phase 3 because the prompt explicitly scopes Trace Console UI to Phase 3.
