# Provider Trace Contracts

## Purpose

ProviderTrace is the durable audit bridge between external provider output and
deterministic observation validation. It records provider request metadata,
response parse status, rejection/failure details, retry count, and redacted
diagnostics. It is candidate/audit data only.

## Logical Table Contract

`provider_traces` rows must support these logical fields:

| Field | Meaning |
| --- | --- |
| `id` | Stable ProviderTrace id |
| `workspaceId` | Workspace owning the extraction |
| `sourceDocumentId` | Source document linked to the EvidenceWindow |
| `evidenceWindowId` | Window sent to provider |
| `analysisLensId` | Lens used for extraction |
| `targetPersonId` | Person being extracted |
| `domain` | One of core, dialogue, decision, relationship, topic |
| `schemaVersion` | Provider output schema version |
| `policyVersion` | Extraction or validation policy version |
| `providerKind` | External provider family or protocol |
| `endpointRef` | Redacted endpoint/model reference |
| `modelRef` | Configured model or endpoint id |
| `correlationId` | Cross-service trace id |
| `requestHash` | Deterministic hash of redacted request content |
| `redactedRequestMetadata` | Request summary without secrets |
| `responseId` | Provider response/request id when available |
| `rawOutput` | Candidate/audit raw output under audit policy |
| `rawOutputAuditStatus` | Raw output storage/redaction state |
| `parseStatus` | created, parsed, rejected, or failed |
| `rejectionReason` | Stable rejection reason when invalid |
| `retryCount` | Worker/provider retry count |
| `tokenInputCount` | Provider input token count when reported |
| `tokenOutputCount` | Provider output token count when reported |
| `latencyMs` | Provider call duration |
| `errorCode` | Redacted typed error code |
| `redactedError` | Operator-facing error detail without secrets |
| `createdAt` | Creation time |
| `updatedAt` | Last mutation time |

Implementation may split these logical fields across tables only if repository
methods preserve the same behavior-level contract.

## Status State Machine

```text
created
  -> parsed
  -> rejected
  -> failed
```

Rules:

- `created` is used after request metadata exists but before final parse state.
- `parsed` means provider output satisfies provider schema.
- `rejected` means provider output exists but violates schema or PRD boundary.
- `failed` means provider call, dependency, or persistence failed before a
  parsed candidate was available.
- `parsed` is not formal evidence acceptance.

## Repository Contract

Required methods:

- `createProviderTrace(input)`
- `upsertProviderTraceForCommand(input)`
- `getProviderTrace(providerTraceId)`
- `findProviderTraceByCommandKey(commandKey)`
- `markProviderTraceParsed(providerTraceId, parseResult)`
- `markProviderTraceRejected(providerTraceId, rejection)`
- `markProviderTraceFailed(providerTraceId, failure)`
- `listProviderTraces(filter)`

Concurrency:

- The command key must be unique for
  `workspaceId + evidenceWindowId + targetPersonId + domain + schemaVersion + policyVersion`.
- Duplicate job delivery must not create duplicate traces for the same command
  key.
- A duplicate command may return an idempotent replay result if the existing
  trace is compatible.

Redaction:

- Repository inputs must accept only redacted request metadata.
- Raw credentials are rejected at repository boundary if detectable.
- Error messages are normalized into `errorCode` plus redacted detail.

## Parse Persistence Contract

For successful provider schema parse:

```text
{
  providerTraceId,
  parseStatus: "parsed",
  rawOutputAuditStatus,
  parsedCandidateSummary,
  tokenUsage,
  latencyMs
}
```

Required behavior:

- Persist ProviderTrace first.
- Then enqueue observation-validation by providerTraceId.
- Do not write EvidenceRef, ObservationRecord, PersonEvidenceIndex, aggregation
  rows, PersonaSnapshot, PersonaDocument, or Answer.

For rejected provider output:

```text
{
  providerTraceId,
  parseStatus: "rejected",
  rejectionReason,
  issues,
  redactedError
}
```

Required behavior:

- Persist rejection state.
- Do not enqueue observation-validation.
- Do not create formal evidence rows.

For provider/dependency failure:

```text
{
  providerTraceId,
  parseStatus: "failed",
  errorCode,
  recoverability,
  retryCount,
  redactedError
}
```

Required behavior:

- Retry transient failures according to queue policy.
- Persist final failure state when retries are exhausted or failure is final.

## Observation Validation Handoff Contract

Queue: `observation-validation`

Required payload:

```text
{
  workspaceId,
  providerTraceId,
  evidenceWindowId,
  analysisLensId,
  domain,
  schemaVersion,
  policyVersion,
  correlationId
}
```

Producer:

- provider extraction worker after ProviderTrace persistence with
  `parseStatus: parsed`.

Consumer:

- deterministic observation validation worker.

Job identity:

- `validate:{providerTraceId}` or a queue-runtime helper that resolves to the
  same logical uniqueness.

Rules:

- If ProviderTrace persistence fails, no validation job is enqueued.
- If the ProviderTrace is rejected or failed, no validation job is enqueued.
- Validation worker reads provider candidate data by ProviderTrace id through
  repositories; it does not trust raw payload copies.

## Forbidden Formal Consumption

ProviderTrace raw output must never be consumed directly by:

- PersonaDocument generation;
- PersonaAnswer generation;
- cross-window aggregation;
- EvidenceRef creation;
- ObservationRecord creation.

All formal memory writes require deterministic validation after ProviderTrace.
