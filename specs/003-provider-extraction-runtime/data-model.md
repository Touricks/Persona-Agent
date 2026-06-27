# Data Model: Provider Extraction Runtime

## Model Groups

| Layer | Entities | Purpose |
| --- | --- | --- |
| Configuration Layer | ProviderEndpointConfig, ProviderHealthReport | Verify configured external model availability without leaking secrets |
| Command Layer | WindowExtractionCommand, ProviderRequestEnvelope, ProviderDomainSchemaRef | Describe queued provider extraction work and request construction |
| Persistence Layer | ProviderTrace, ProviderTraceAttempt, ProviderTraceRepositoryResult | Persist provider request/response audit and parse outcome |
| Parsing Layer | ProviderParseResult, ProviderRejectionReason, ProviderFailureState | Convert raw output into candidate/audit state or typed rejection |
| Continuation Layer | ObservationValidationCommand, ObservationValidationEnqueueResult | Continue only after trace persistence succeeds |
| Audit Layer | ProviderAuditSummary, ProviderTraceListFilter | Show redacted provider runtime state through `/test` or audit behavior |

## Configuration Layer

### ProviderEndpointConfig

Fields: `baseUrl`, `endpointId`, `apiKeyPresent`, `timeoutMs`,
`healthPolicyVersion`, `loadedFrom`.

Relationships:

- Built from `.env` and `.env.local`.
- Consumed by provider health check and Responses API client.
- Never persisted with raw credentials.

Validation:

- `baseUrl` must be a valid URL.
- `endpointId` must be non-empty for provider-backed extraction.
- `apiKeyPresent` is boolean; raw key values are not exposed.
- Missing required fields produce `provider_unconfigured`.

### ProviderHealthReport

Fields: `ok`, `checkedAt`, `baseUrlHost`, `endpointId`, `providerKind`,
`statusCode`, `latencyMs`, `recoverability`, `errorCode`, `redactedDiagnostics`.

Relationships:

- Produced before provider-backed implementation and at provider readiness
  boundaries.
- May be consumed by `/ready`, `/test`, or implementation preflight logs.

Validation:

- Must not include `TEXT_API_KEY`, bearer tokens, full authorization headers, or
  unredacted request bodies.
- `ok: false` with `provider_unavailable`, `provider_unauthorized`,
  `provider_timeout`, or `provider_unconfigured` blocks provider-backed edits.
- `endpointId` may be shown because it is a model/endpoint reference, not a
  credential.

## Command Layer

### WindowExtractionCommand

Fields: `workspaceId`, `sourceDocumentId`, `evidenceWindowId`,
`analysisLensId`, `targetPersonId`, `domain`, `schemaVersion`,
`policyVersion`, `correlationId`, `requestedAt`.

Relationships:

- Transported by `window-extraction-orchestration` through BullMQ/Redis.
- Produced by evidence-window build, queue outbox, or typed task client.
- Consumed by worker orchestration.
- Produces one ProviderTrace per deterministic extraction attempt group.

Validation:

- `domain` must be one of the five PRD domains: `core`, `dialogue`,
  `decision`, `relationship`, `topic`.
- `schemaVersion` and `policyVersion` are required because provider prompts and
  validation policies can change.
- `correlationId` is required and flows into request metadata and logs.
- The deterministic job id must include or hash
  `evidenceWindowId`, `targetPersonId`, `domain`, `schemaVersion`, and
  `policyVersion`. If queue runtime uses a `payloadHash`, those fields must be
  part of the canonical hash input.

### ProviderRequestEnvelope

Fields: `providerTraceId`, `workspaceId`, `correlationId`, `domain`,
`schemaVersion`, `policyVersion`, `requestSchemaName`, `responseJsonSchema`,
`inputText`, `temperature`, `timeoutMs`, `redactedMetadata`.

Relationships:

- Built by `packages/ai` from WindowExtractionCommand, EvidenceWindow,
  AnalysisLens, target person context, and canonical timeline messages.
- Sent through the Responses API client.
- Redacted request metadata is persisted in ProviderTrace.

Validation:

- Must follow `docs/reference/responseAPI_example/` protocol: `POST /responses`,
  JSON schema response format, `stream: false`, and project-configured model.
- Must include the evidence window id, message ids, lens id or lens descriptor,
  target person id, domain, schema version, policy version, and correlation id.
- Must include only messages in the EvidenceWindow.
- Must not ask the provider to create EvidenceRef, ObservationRecord,
  PersonaDocument, Answer, final confidence, or generated ids.

### ProviderDomainSchemaRef

Fields: `domain`, `schemaVersion`, `schemaName`, `jsonSchema`,
`zodParserName`, `forbiddenFields`.

Relationships:

- Owned by `packages/contracts` and `packages/ai`.
- Used by request builder and parse result logic.

Validation:

- `jsonSchema.additionalProperties` must be false at root and nested object
  levels.
- Parser must reject forbidden fields: `confidence`, `stability`, `timeScope`,
  free `dimension`, `subjectPersonId`, CandidateObservation `status`,
  generated ids, and unknown fields.
- Schema version changes require tests for all five domains.

## Persistence Layer

### ProviderTrace

Fields: `id`, `workspaceId`, `sourceDocumentId`, `evidenceWindowId`,
`analysisLensId`, `targetPersonId`, `domain`, `schemaVersion`,
`policyVersion`, `providerKind`, `endpointRef`, `modelRef`, `correlationId`,
`requestHash`, `redactedRequestMetadata`, `responseId`, `rawOutput`,
`rawOutputAuditStatus`, `parseStatus`, `rejectionReason`, `retryCount`,
`tokenInputCount`, `tokenOutputCount`, `latencyMs`, `errorCode`,
`redactedError`, `createdAt`, `updatedAt`.

Relationships:

- Written by worker provider orchestration.
- Read by audit routes and observation-validation jobs.
- Referenced by `ObservationValidationCommand`.

Validation:

- `rawOutput` is candidate/audit data only.
- `parseStatus` is one of `created`, `parsed`, `rejected`, or `failed`.
- `rawOutputAuditStatus` is one of `not_received`, `stored`, `redacted`,
  `rejected_sensitive`, or `omitted_by_policy`.
- Secrets are never persisted in request metadata or error fields.
- Trace insertion must complete before observation-validation is enqueued.
- Duplicate commands must return the existing compatible trace or produce an
  idempotent replay result; they must not create duplicate candidate rows for
  the same window/person/domain/schema/policy tuple.

State transitions:

```text
created
  -> parsed
  -> rejected
  -> failed
```

Rules:

- `parsed` means strict schema parsing passed; it does not mean
  ObservationRecord acceptance.
- `rejected` means provider output was received but violates provider schema or
  PRD boundary rules.
- `failed` means provider call or persistence failed before usable output was
  parsed.

### ProviderTraceAttempt

Fields: `providerTraceId`, `attempt`, `startedAt`, `finishedAt`,
`status`, `latencyMs`, `providerStatusCode`, `errorCode`, `redactedError`.

Relationships:

- May be stored in the ProviderTrace row as structured metadata or in a child
  table if implementation needs per-attempt audit.
- Used to explain retry behavior.

Validation:

- Attempt count follows queue retry policy.
- Transient provider errors are retryable.
- Contract-invalid output becomes final after configured parse attempts.

### ProviderTraceRepositoryResult

Fields: `providerTraceId`, `created`, `idempotentReplay`, `parseStatus`,
`persistedAt`, `errorCode`.

Validation:

- `created: true` only when a durable row was inserted or updated.
- `idempotentReplay: true` only when an equivalent trace already exists and no
  duplicate side effect is written.
- Persistence failures are classified before downstream enqueue.

## Parsing Layer

### ProviderParseResult

Fields: `providerTraceId`, `domain`, `schemaVersion`, `status`,
`parsedCandidate`, `rejectionReason`, `issues`, `parsedAt`.

Relationships:

- Produced by strict provider output parsing.
- Stored through ProviderTrace.
- Consumed by observation-validation only by reference to ProviderTrace, not by
  directly passing raw provider output into formal evidence writes.

Validation:

- `status` is `parsed` or `rejected`.
- `parsedCandidate` is provider candidate data only.
- Unknown fields or PRD-forbidden fields return `rejected`.

### ProviderRejectionReason

Values: `malformed_json`, `schema_invalid`, `forbidden_field`,
`unknown_field`, `old_schema_version`, `window_reference_invalid`,
`sensitive_raw_output`, `provider_contract_invalid`.

Validation:

- `window_reference_invalid` does not create EvidenceRef.
- `sensitive_raw_output` stores redacted audit details only.

### ProviderFailureState

Values: `provider_unconfigured`, `provider_unavailable`,
`provider_unauthorized`, `provider_timeout`, `provider_http_error`,
`provider_contract_invalid`, `parse_rejected`, `trace_persistence_failed`,
`dependency_unavailable`.

Validation:

- `provider_timeout`, `provider_http_error` with 5xx, rate limit, and
  `dependency_unavailable` are retryable under queue policy.
- `provider_unconfigured`, `provider_unauthorized`, and
  `provider_contract_invalid` are final until configuration, prompt, or schema
  changes.

## Continuation Layer

### ObservationValidationCommand

Fields: `workspaceId`, `providerTraceId`, `evidenceWindowId`,
`analysisLensId`, `domain`, `schemaVersion`, `policyVersion`, `correlationId`.

Relationships:

- Produced only by successful provider trace persistence with parsed candidate
  data.
- Transported by `observation-validation`.
- Consumed by deterministic validation.

Validation:

- `providerTraceId` is required.
- The target ProviderTrace must exist and have `parseStatus: parsed`.
- The command must not include raw provider output as the durable source of
  truth.

### ObservationValidationEnqueueResult

Fields: `providerTraceId`, `queueName`, `jobId`, `enqueued`,
`dependencyStatus`, `recoverability`, `errorCode`.

Validation:

- `enqueued: true` only after ProviderTrace persistence succeeds.
- If enqueue fails after trace persistence, the failure is visible as retryable
  queue/outbox state.

## Audit Layer

### ProviderAuditSummary

Fields: `providerTraceId`, `workspaceId`, `evidenceWindowId`, `domain`,
`schemaVersion`, `policyVersion`, `endpointRef`, `modelRef`, `parseStatus`,
`rawOutputAuditStatus`, `rejectionReason`, `retryCount`, `tokenUsage`,
`latencyMs`, `createdAt`, `updatedAt`.

Relationships:

- Exposed by `/test` or workspace audit routes.
- Reads ProviderTrace and optional queue status.

Validation:

- Must not expose raw credentials, authorization headers, DB URLs, Redis URLs,
  or provider request secrets.
- Raw output visibility is explicit and redacted according to audit policy.

### ProviderTraceListFilter

Fields: `workspaceId`, `sourceDocumentId`, `evidenceWindowId`, `domain`,
`parseStatus`, `limit`, `cursor`.

Validation:

- `workspaceId` is required.
- `limit` is bounded for local audit responsiveness.

## Deferred Entities

ObservationRecord, EvidenceRef, PersonEvidenceIndex, PersonaSnapshot,
PersonaDocument, AnswerTrace, and PersonaAnswer are downstream entities. This
slice may enqueue observation-validation, but it must not claim deterministic
acceptance, aggregation, document generation, or answer generation completion.
