# Queue Runtime Contracts

## Contract Style

Queue contracts are TypeScript/Zod runtime contracts owned by
`packages/contracts`. API and worker code must import queue names, payload
schemas, job id helpers, and retry classifications from shared contracts or a
single runtime adapter. BullMQ classes are only used inside queue runtime code.

## Queue Name Set

| Queue | Required status in this slice | Payload owner | Job id format |
| --- | --- | --- | --- |
| `import-normalization` | runtime-complete | `importNormalizationJobPayloadSchema` | `import:{sourceDocumentId}:{parserPolicyVersion}` |
| `outbox-publish` | runtime-complete | `outboxPublishJobPayloadSchema` | `outbox:{outboxId}` |
| `evidence-window-build` | registry/contract | `evidenceWindowBuildJobPayloadSchema` | `window:{sourceDocumentId}:{analysisLensId}:{windowPolicyVersion}` |
| `window-extraction-orchestration` | registry/contract | `windowExtractionOrchestrationJobPayloadSchema` | `extract:{sourceDocumentId}:{analysisLensId}:{payloadHash}` |
| `observation-validation` | registry/contract | `observationValidationJobPayloadSchema` | `validate:{providerTraceId}` |
| `person-evidence-indexing` | registry/contract | `personEvidenceIndexingJobPayloadSchema` | `index:{observationRecordId}` |
| `cross-window-aggregation` | registry/contract | `crossWindowAggregationJobPayloadSchema` | `aggregate:{workspaceId}:{personId}:{domain}:{policyVersion}` |
| `persona-snapshot-build` | registry/contract | `personaSnapshotBuildJobPayloadSchema` | `snapshot:{workspaceId}:{parentCommitIdOrRoot}:{trigger}:{affectedHash}` |
| `persona-document-build` | registry/contract | `personaDocumentBuildJobPayloadSchema` | `document:{workspaceId}:{personaCommitId}:{personId}` |
| `persona-answer` | registry/contract | `personaAnswerJobPayloadSchema` | `answer:{workspaceId}:{personId}:{personaCommitId}:{questionHash}` |
| `evaluation` | registry/contract | `evaluationJobPayloadSchema` | `eval:{workspaceId}:{fixtureSetId}:{gateName}` |

## Payload Requirements

All payloads:

- MUST be strict schemas.
- MUST include `workspaceId` unless the job is purely global.
- MUST include a policy/schema version when output can change with policy.
- MUST include enough domain ids to produce a deterministic job id.
- MUST parse at producer and consumer boundaries.

### ImportNormalizationJobPayload

```text
{
  workspaceId,
  sourceDocumentId,
  importFormat,
  parserPolicyVersion
}
```

Producer: API source import or outbox publisher.

Consumer: import-normalization worker.

Required behavior:

- Reads SourceDocument raw text through repository.
- Writes CanonicalTimelineMessage and ImportQualityReport through repository.
- Duplicate delivery returns idempotent success.

### OutboxPublishJobPayload

```text
{
  workspaceId,
  outboxId,
  publisherPolicyVersion
}
```

Producer: scheduler or manual runtime trigger.

Consumer: outbox publisher worker.

Required behavior:

- Reads one pending or retryable outbox row.
- Validates row payload against target queue.
- Enqueues BullMQ job using row `jobId`.
- Marks row `sent` only after enqueue succeeds.

### PersonaAnswerJobPayload

```text
{
  workspaceId,
  personId,
  personaCommitId,
  questionHash,
  answerPolicyVersion
}
```

Status in this slice: registry/contract only. The provider-backed answer
handler remains a later runtime slice and requires provider health before
implementation.

## Queue Defaults

| Queue class | Attempts | Backoff | Concurrency | Timeout |
| --- | --- | --- | --- | --- |
| import/source jobs | 3 | exponential | 2 local | 60s |
| outbox publisher | 5 | exponential | 1 local | 30s |
| provider-backed jobs | 2-3 | provider-aware exponential | 1 local | 180s |
| commit/read-model jobs | 3 | exponential | 1-2 local | 60-120s |
| evaluation jobs | 2 | exponential | 1 local | 120s |

## Producer Boundary

Typed task client methods:

- `enqueueImportNormalization(payload)`
- `enqueueOutboxPublish(payload)`
- `enqueue(queueName, payload)` only if queue name is typed and schema-backed.

Producer return shape:

```text
{
  queueName,
  jobId,
  enqueued,
  dependencyStatus,
  recoverability
}
```

`dependencyStatus` is `ready` or `dependency_unavailable`. Secrets are never
included.

## Consumer Boundary

Worker wrapper responsibilities:

- Parse payload using queue schema.
- Build WorkerJobContext.
- Run handler.
- Classify thrown errors.
- Let BullMQ retry retryable errors.
- Convert final validation errors to final failure state.
- Log queueName, jobId, workspaceId, attempt, duration, and retryability.

## Forbidden Patterns

- API routes importing `Queue`, `Worker`, or `QueueEvents` directly.
- Final runtime chain using arrays, timers, or direct function calls instead of
  Redis/BullMQ.
- Handler files writing raw SQL directly when repository methods exist.
- Provider-backed queue jobs substituting sample output when provider is
  unavailable.
