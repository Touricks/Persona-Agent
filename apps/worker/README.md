# apps/worker

Status: Chat module Phase 3 worker runtime switch.

## Code Files

- `src/agent-chat-transcript-import-handler.ts`: `import_agent_chat_transcript` worker handler that delegates user-owned transcript import to `AgentChatTranscriptImportRepository`.
- `src/bullmq-task-client.ts`: typed BullMQ producer client, deterministic enqueue, queue depth, Redis ping, and test queue cleanup helpers.
- `src/chat-response-handler.ts`: `generate_persona_chat_reply` worker handler that parses chat-response tasks, delegates to `PersonaChatOrchestrator`, and maps provider/repository/schema failures into worker runtime classifications.
- `src/dev-worker.ts`: local development Worker process that starts implemented queue handlers, rejects `LANGCHAIN_TRACING_V2`, selects Persona Chat fixed or LangChain runtime from `PERSONA_CHAT_RUNTIME` with LangChain default and fixed kill switch, preflights function calling, injects Responses API providers, and runs the periodic queue outbox publisher.
- `src/env.ts`: repository-local `.env.local` loader for worker runtime commands.
- `src/errors.ts`: worker runtime error classes, failure classification, and redaction helpers.
- `src/index.ts`: public re-export entrypoint for worker runtime infrastructure.
- `src/local-model-call-trace.ts`: optional local JSONL debug trace writer for external model calls with recursive secret-field redaction.
- `src/local-model-call-trace.test.ts`: unit tests for disabled trace behavior, enabled JSONL output, redaction, and config validation.
- `src/outbox-publisher.ts`: durable `queue_outbox` replay into BullMQ through the typed task client.
- `src/outbox-repository.ts`: Postgres repository for claiming, marking, and inspecting queue outbox rows.
- `src/profile-build-handler.ts`: `start_profile_build` worker orchestrator that marks the run started, calls extraction, verifies candidates, runs deterministic merge/version save, applies retention cleanup, and finalizes trace.
- `src/profile-extraction-provider.ts`: external provider boundary, `.env` config loader, docs/reference-aligned base URL normalization, and OpenAI-compatible Responses API client for profile extraction.
- `src/profile-extraction-provider.test.ts`: unit tests for Responses API request shape, successful local model-call trace output, and HTTP failure trace output.
- `src/persona-chat-reply-provider.ts`: external provider boundary for `persona.reply.generate.v1`, registry-owned prompt/schema lookup, docs/reference-aligned Responses API request shape, local model-call trace output, and status-free final output parsing.
- `src/persona-chat-reply-provider.test.ts`: unit tests for Persona Chat reply provider JSON-schema request shape with explicit history blocks, local trace redaction, schema rejection, and retryable HTTP provider failures.
- `src/profile-extraction-service.ts`: profile extraction workflow service that resolves provider-surface registry metadata, calls an injected provider, parses contract output, and records trace-only extraction state.
- `src/profile-merge-service.ts`: deterministic worker merge service that converts accepted backend-owned observations into five-domain PersonaDocument candidates, calls repository save/retention/finalize methods, and handles completed-no-delta runs.
- `src/queue-registry.ts`: queue names, deterministic idempotency keys, BullMQ-safe job ids, and worker naming helpers.
- `src/queue-runtime.test.ts`: Redis/Postgres integration tests for queue payloads, deterministic enqueue, outbox replay, worker run idempotency, Profile Build orchestration idempotency, extraction/verification behavior, provider failure classification, Agent Chat transcript import handling, chat-response handler classification, LangChain chat trace invariants, relationship-block accounting, Chinese ambiguity status persistence, and readiness.
- `src/readiness.ts`: Redis ping and BullMQ queue depth readiness aggregation.
- `src/readiness-cli.ts`: CLI readiness probe for local worker Redis and queue-depth checks.
- `src/redis-config.ts`: Redis runtime config loader with repository Docker defaults.
- `src/worker-run-repository.ts`: Postgres `worker_runs` start/finish logging and duplicate-attempt guard.
- `src/worker-runtime.ts`: BullMQ worker factory that parses payloads and wraps handlers in worker run logging.

## Implemented Business Logic

- BullMQ is the runtime transport for PersonaMemory jobs; Redis is not product truth.
- `BullMqTaskClient` parses queue tasks through `@persona-memory/contracts/queue`, builds deterministic job ids, and publishes jobs to BullMQ.
- `QueueOutboxRepository` and `publishPendingOutbox` replay durable `queue_outbox` rows into BullMQ and mark rows `sent`, `failed_retryable`, or `failed_final`.
- `WorkerRunRepository` and `runWithWorkerRunLog` write `worker_runs` lifecycle rows and skip duplicate job attempts by `job_id` + `attempt_number`.
- `createQueueWorker` creates BullMQ workers that parse payloads and use worker run logging before handler execution.
- `handleProfileBuildTask` intentionally consolidates Profile Build orchestration in the `profile-build` queue because current extraction input is run-scoped rather than target/section/chunk-scoped.
- `handleProfileBuildTask` handles only typed `start_profile_build` tasks, marks the run running, calls `runProfileExtraction`, passes parsed candidate signals to the backend verifier, then runs deterministic merge, version save/no-delta, retention cleanup, and final trace writing.
- Duplicate `start_profile_build` deliveries skip provider extraction after `verify_candidate_signals` has already succeeded and skip the whole chain once `write_trace` has succeeded.
- `runProfileExtraction` prepares extraction context, uses registered `profile.extract.signal.v1` prompt/schema metadata, calls an injected external provider boundary, parses `ProfileExtractionSignalSet`, and persists provider trace plus extraction step/toolcall summaries.
- Extraction input message ids are source-qualified (`src{N}:{sourceMessageId}` via contracts `qualifiedExtractionMessageId`) so evidence references stay unique across multi-source builds; the db verifier indexes the same qualified form (see `docs/logs/issues/multisource_evidence_id_collision/`).
- `runProfileExtraction` sends a 32768-token Responses API output budget so long processed sources can return complete structured five-domain candidate JSON instead of being truncated as `incomplete`.
- The Responses provider defaults to a 300 second request timeout for long profile extraction calls and supports `TEXT_TIMEOUT_MS` for local override.
- The Responses provider can append one local JSONL debug record per external call when `PERSONA_LOCAL_TRACE_ENABLED=true` and `PERSONA_LOCAL_WORKSPACE_DIR` is configured.
- Local model-call JSONL records include the docs/reference-aligned `/responses` request body, prompt/schema/surface metadata, duration, HTTP/provider status, response body, and sanitized errors; secret-shaped fields are redacted before disk writes.
- Local model-call JSONL files are developer observability only and do not replace Postgres `provider_traces`, `workflow_tool_calls`, verification rows, or Trace Console read models as product truth.
- Provider request failures are classified as `retryable_provider`; provider schema rejection records a rejected extraction trace and does not write profile memory.
- `runProfileMergeAndVersion` reads only accepted `observation_records`, never provider output, excludes rejected/other-role candidates, writes no commit for no-delta runs, and calls existing repository transactions for PersonaVersion save and retention cleanup.
- Successful merge saves one PersonaVersionCommit/PersonaDocument/profile-block/head/audit set per changed target role; completed-no-delta runs skip commit creation.
- Retention cleanup is invoked only after completed or completed-no-delta state and preserves already persisted retention summaries on duplicate delivery.
- `handleAgentChatTranscriptImportTask` handles typed `import_agent_chat_transcript` tasks and writes only transcript source/binding/profile-build queue state through `AgentChatTranscriptImportRepository`.
- `handleChatResponseTask` handles typed `generate_persona_chat_reply` tasks and delegates reply generation to `PersonaChatOrchestrator` without raw SQL in the handler.
- `startDevWorker` keeps Persona Chat LangChain runtime as the P5 default, preserves `PERSONA_CHAT_RUNTIME=fixed` as an operational kill switch, preflights the custom Ark Responses LangChain model before accepting work, and fails fast if `LANGCHAIN_TRACING_V2` is set.
- `ResponsesPersonaChatReplyProvider` calls the registered `persona.reply.generate.v1` surface through the OpenAI-compatible Responses API, parses final-reply input with explicit bounded history blocks, validates the status-free final output schema, writes optional local JSONL model-call traces, and classifies HTTP/provider failures for worker retry.
- Extraction and orchestration tests mock only true external/model boundaries; accepted candidates are verified and merged through real repository logic, LangChain chat tests persist through real Postgres repositories, while rejected provider output never creates PersonaDocument, PersonaVersionCommit, or PersonaHead rows.
- Agent Chat import handler tests use real Postgres rows and verify no evidence, observation, PersonaDocument, PersonaVersionCommit, or PersonaHead rows are written.
- Readiness reports Redis ping and queue depth for every registered queue.
- `pnpm --filter @persona-memory/worker dev` starts implemented local worker handlers for `profile-build`, `chat-transcript-import`, and `chat-response`, plus a periodic durable outbox publisher.
- `pnpm --filter @persona-memory/worker ready -- --json` reports Redis and queue readiness for local command orchestration.

## Dependencies

- Runtime: `@persona-memory/contracts`, `@persona-memory/db`, `@persona-memory/deepagent-runtime`, `@persona-memory/provider-surface`, `bullmq`, `ioredis`, `pg`, `pino`.
- Runtime services for integration tests: repository-owned Redis and Postgres from Docker Compose.
- Test/dev inherited from the root workspace: TypeScript, Vitest, ESLint, and TypeScript ESLint.

## Consumers

- Current consumers: root `pnpm worker:check`, `pnpm typecheck`, `pnpm test`, and `pnpm lint`.
- Current consumers: root local runtime commands call `pnpm --filter @persona-memory/worker dev` and `pnpm --filter @persona-memory/worker ready -- --json`.
- Current consumers: developers can inspect `{PERSONA_LOCAL_WORKSPACE_DIR}/.persona/traces/model-calls.jsonl` when local trace is explicitly enabled.
- Future consumers: `apps/api` command handlers, `apps/worker` domain handlers, source import workflow, profile build workflow, profile extraction, profile merge, persona version save, chat response, and trace/read-model APIs.
