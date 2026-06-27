# Provider Runtime Contracts

## Purpose

Provider extraction turns an EvidenceWindow and AnalysisLens into candidate
observations through the configured external Responses API provider. The
provider is an external proposal source only. The runtime contract proves
health, request construction, queue execution, strict parsing, ProviderTrace
persistence, and downstream validation enqueue.

## Source Authority

- Product behavior: `docs/prd/PRD_v8.md`
- Provider architecture: `docs/core/architecture/agent_v1.md`
- Runtime/backend behavior: `docs/core/architecture/runtime_flow_v1.md` and
  `docs/core/architecture/backend_v1.md`
- Behavior-level API authority:
  `docs/core/contracts/contract_mapping_v1.md`
- Provider protocol examples: `docs/reference/responseAPI_example/`
- Queue behavior prerequisite:
  `docs/self-use/stage2_docs/queue_runtime_v1.md` and
  `specs/002-bullmq-queue-runtime/`

## Provider Health Contract

Input configuration:

```text
{
  TEXT_BASE_URL,
  TEXT_ENDPOINT_ID,
  TEXT_API_KEY
}
```

Output:

```text
{
  ok,
  checkedAt,
  providerKind,
  baseUrlHost,
  endpointId,
  latencyMs,
  statusCode,
  recoverability,
  errorCode,
  diagnostics
}
```

Rules:

- Health runs before editing provider-backed implementation code.
- `TEXT_API_KEY` and authorization headers are never printed, persisted, or
  returned.
- Missing required values returns `provider_unconfigured`.
- Unauthorized provider response returns `provider_unauthorized`.
- Timeout or network failure returns `provider_unavailable` or
  `provider_timeout`.
- Provider health failure pauses implementation and requires user assistance.

## Window Extraction Queue Contract

Queue: `window-extraction-orchestration`

Required payload:

```text
{
  workspaceId,
  sourceDocumentId,
  evidenceWindowId,
  analysisLensId,
  targetPersonId,
  domain,
  schemaVersion,
  policyVersion,
  correlationId
}
```

Producer:

- evidence-window build continuation;
- queue outbox publisher;
- typed API task client when a behavior-level route accepts an extraction
  command.

Consumer:

- worker provider extraction orchestration.

Job identity:

- Must be deterministic for a logical extraction command.
- Must include or canonically hash `evidenceWindowId`, `targetPersonId`,
  `domain`, `schemaVersion`, and `policyVersion`.
- If `specs/002-bullmq-queue-runtime/` finalized a `payloadHash` helper, that
  helper must use those fields in canonical order.

Required behavior:

- API/business services do not import BullMQ classes directly.
- Worker loads EvidenceWindow, AnalysisLens, target person context, and timeline
  messages through repositories/services.
- Worker builds a Responses API request through `packages/ai`.
- Worker persists ProviderTrace before enqueueing observation-validation.
- Worker does not create EvidenceRef or ObservationRecord directly.

## Provider Request Builder Contract

Input:

```text
{
  workspaceId,
  evidenceWindow,
  analysisLens,
  targetPerson,
  timelineMessages,
  domain,
  schemaVersion,
  policyVersion,
  correlationId
}
```

Output:

```text
{
  schemaName,
  jsonSchema,
  temperature,
  instructions,
  inputText,
  redactedMetadata
}
```

Rules:

- Request follows `POST /responses` with JSON schema response format.
- `inputText` includes only messages belonging to the EvidenceWindow.
- Request includes window id, message ids, lens id or descriptor, target person
  id, domain, schema version, policy version, and correlation id.
- `temperature` is deterministic for extraction unless docs/core is amended.
- Prompt/instructions must not ask the provider for confidence, stability,
  generated ids, EvidenceRef, ObservationRecord, PersonaDocument, or Answer.
- Request builder tests must cover all five domains.

## Provider Output Parse Contract

Input:

```text
{
  providerTraceId,
  domain,
  schemaVersion,
  outputText
}
```

Output:

```text
{
  status,
  parsedCandidate,
  rejectionReason,
  issues
}
```

Rules:

- Output schemas are strict at root and nested object levels.
- Root output includes a provider window status and domain-specific candidate
  maps.
- CandidateObservation output may contain claim/evidence/counterEvidence and
  bounded scope hints only.
- Forbidden fields are rejected: `confidence`, `stability`, `timeScope`, free
  `dimension`, `subjectPersonId`, CandidateObservation `status`, generated ids,
  and unknown fields.
- Parse success does not imply formal evidence acceptance.
- Parse rejection must be persisted as ProviderTrace audit state and must not
  create ObservationRecord or EvidenceRef.

## Worker Runtime Contract

Worker responsibilities:

- Parse job payload using shared queue payload schema.
- Load required DB state.
- Build provider request.
- Call provider through the external seam.
- Persist ProviderTrace with redacted request metadata and parse result.
- Enqueue observation-validation only after trace persistence succeeds.
- Classify errors for BullMQ retry/final behavior.

Retry classification:

| Failure | Retryable | Runtime behavior |
| --- | --- | --- |
| provider unavailable | yes when transient | retry with provider-aware backoff |
| provider timeout | yes | retry with provider-aware backoff |
| provider unauthorized | no | final provider configuration failure |
| provider contract invalid | no after parse attempts | persist rejected trace |
| malformed JSON | no after parse attempts | persist rejected trace |
| trace persistence transient | yes | retry before validation enqueue |
| trace persistence invariant | no | fail final and audit |

## Final Runtime Chain Prohibitions

- No sample provider output as the runtime success path.
- No canned persona data or static JSON as final UX/API behavior.
- No direct API route provider call for long-running extraction.
- No internal repository, job handler, route handler, or persona-core policy
  replacement in final chain tests.
- Boundary doubles are allowed only at the external provider seam in
  deterministic tests.
