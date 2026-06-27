# Research: Provider Extraction Runtime

## Decision: Use the Responses API client path for provider extraction

**Rationale**: `docs/reference/responseAPI_example/POST.md` and
`json_schema/post.md` define the project-local provider protocol:
`TEXT_BASE_URL`, `TEXT_ENDPOINT_ID`, `TEXT_API_KEY`, `POST /responses`,
`store`, `stream: false`, and JSON-schema response format. The repository
already has `packages/ai/src/v8/provider.ts`, which builds a Responses API JSON
schema request and extracts text from `output_text` or `output[].content[]`.

**Alternatives considered**:

- Use the older chat-completions compatible provider wrapper in
  `packages/ai/src/provider/provider.ts`: rejected for this slice because the
  active reference material is Responses API.
- Build provider calls inside API routes: rejected because docs/core requires
  long-running provider work in workers.

## Decision: Provider health is a hard implementation gate

**Rationale**: `.specify/memory/constitution.md`, AGENTS.md, and
`docs/core/architecture/agent_v1.md` require checking configured provider
availability before provider-backed implementation. If provider health fails,
implementation must pause and request user assistance.

**Alternatives considered**:

- Continue with sample output until provider returns: rejected because final UX
  chain must not use sample-output fallback.
- Treat health as a post-implementation smoke test only: rejected because
  request builders and provider assumptions can drift from the real endpoint.

## Decision: Provider boundary doubles are allowed only at the external seam

**Rationale**: TDD needs deterministic tests for success, timeout,
unavailable, and contract-invalid output without forcing real external calls in
every test. The allowed seam is the external provider client/fetch boundary.
Internal route handlers, job handlers, repositories, contracts, and persona-core
policies remain real in final chain tests.

**Alternatives considered**:

- Mock worker job handlers or repositories: rejected because it would not prove
  persisted ProviderTrace side effects.
- Always call the real provider in integration tests: rejected for repeatability
  and cost; a separate provider health smoke proves availability.

## Decision: ProviderTrace persistence precedes observation-validation enqueue

**Rationale**: Provider output is candidate/audit data. The system needs a
durable ProviderTrace row before any downstream validation job can reference
provider output. If trace persistence fails, observation-validation must not be
enqueued.

**Alternatives considered**:

- Pass raw provider output directly to observation validation: rejected because
  it loses auditability and recovery.
- Create ObservationRecord directly from parsed provider output: rejected by
  PRD v8 and agent_v1; deterministic quote/window/numeric validation owns
  formal evidence.

## Decision: Strict provider schemas reject forbidden fields and unknown fields

**Rationale**: PRD v8 forbids provider-generated confidence/stability/time
scope/dimension/person ids/status/generated ids and unknown fields. Current
Zod schemas use `.strict()` and request JSON schemas set
`additionalProperties: false`; this slice must close gaps and test all five
domains.

**Alternatives considered**:

- Strip unknown provider fields and continue: rejected because it hides prompt
  and schema drift.
- Accept provider-generated ids: rejected because ids must be deterministic
  system-owned references.

## Decision: Queue runtime must be verified before claiming provider runtime

**Rationale**: Provider extraction runs as `window-extraction-orchestration`
through BullMQ/Redis. This slice may be planned now, but implementation depends
on DB import and queue runtime being complete or explicitly verified.

**Alternatives considered**:

- Implement provider extraction as a synchronous API endpoint first: rejected
  because it repeats the stateless/direct-handler gap the current architecture
  is eliminating.

## Decision: Audit route exposes redacted trace summaries, not secrets or raw credentials

**Rationale**: `/test` and audit views need operator visibility into request
summary, raw-output audit status, parse status, rejection reason, retry count,
model/endpoint reference, and token cost. They must not expose bearer keys or
raw secret-bearing request headers.

**Alternatives considered**:

- Hide provider raw output completely: rejected because provider contract and
  parse debugging require visible audit state.
- Expose full provider request/headers: rejected by secret hygiene.

## Decision: Provider failures map to typed runtime/audit states

**Rationale**: Provider unavailable, timeout, HTTP failure, contract invalid,
and parse rejection need distinct retry/audit behavior. Queue runtime retries
transient provider errors; contract-invalid output persists rejection state and
does not enqueue observation validation.

**Alternatives considered**:

- Throw untyped errors from worker handlers: rejected because BullMQ retry and
  audit surfaces need stable classifications.
- Treat contract-invalid output as no-signal: rejected because invalid provider
  output is a provider/prompt/schema fault, not evidence absence.
