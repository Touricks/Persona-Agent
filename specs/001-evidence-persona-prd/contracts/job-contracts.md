# Job Contracts: Judgment Transfer Console MVP

## Contract Style

Job payloads and outputs should be represented in `packages/contracts` before
`apps/api` or `apps/worker` depend on them.

## Normalize Timeline Job

Queue name: `timeline-normalization`

Payload:

```json
{
  "jobId": "job_...",
  "workspaceId": "ws_...",
  "sourceDocumentId": "src_..."
}
```

Output:

```json
{
  "workspaceId": "ws_...",
  "sourceDocumentId": "src_...",
  "status": "timeline_ready",
  "messageCount": 42,
  "sourceSpeakers": ["Alice", "Bob"],
  "warnings": []
}
```

Failure output:

```json
{
  "status": "timeline_failed",
  "reason": "unsupported_transcript_shape",
  "recoverability": "retry_or_upload_new_file"
}
```

Rules:

- Must preserve source speaker labels and order.
- Must not emit product roles.
- Must persist parse confidence and warnings.

## Extract Attitude Cards Job

Queue name: `attitude-card-extraction`

Payload:

```json
{
  "jobId": "job_...",
  "workspaceId": "ws_...",
  "bindingVersion": 1
}
```

Output:

```json
{
  "workspaceId": "ws_...",
  "status": "cards_review_required",
  "proposedCardIds": ["card_..."],
  "evidenceSpanIds": ["ev_..."]
}
```

Failure output:

```json
{
  "status": "cards_failed",
  "reason": "invalid_extraction_schema",
  "recoverability": "retry_after_policy_fix"
}
```

Rules:

- Must use user-confirmed binding.
- Must only propose cards with supporting evidence spans.
- Must mark support type as direct expression, inferred pattern, or context.

## Generate Transfer Answer Job

Queue name: `transfer-answer-generation`

Payload:

```json
{
  "jobId": "job_...",
  "workspaceId": "ws_...",
  "questionId": "q_..."
}
```

Output:

```json
{
  "workspaceId": "ws_...",
  "questionId": "q_...",
  "status": "answer_complete",
  "answerId": "ans_...",
  "answerMode": "bounded",
  "usedCardIds": ["card_..."],
  "citedEvidenceSpanIds": ["ev_..."]
}
```

Evidence gap output:

```json
{
  "workspaceId": "ws_...",
  "questionId": "q_...",
  "status": "evidence_gap_recorded",
  "gapId": "gap_...",
  "answerMode": "no_answer"
}
```

Rules:

- Must ignore disabled cards.
- Must apply active correction guidance.
- Must load active Memory Document entries through the P0 MemoryRetriever before
  provider composition.
- Must ignore revoked and superseded memory entries.
- Must use `bounded` or `no_answer` when support is insufficient.
- Must not treat provider style output as evidence.

## Write Memory Document Job

Queue name: `memory-document-write`

Payload:

```json
{
  "jobId": "job_...",
  "workspaceId": "ws_...",
  "trigger": "feedback_submitted",
  "sourceRecordRefs": [
    {
      "type": "feedback_event",
      "id": "fb_..."
    },
    {
      "type": "correction_guidance",
      "id": "corr_..."
    }
  ]
}
```

Output:

```json
{
  "workspaceId": "ws_...",
  "status": "memory_ready",
  "memoryDocumentId": "memdoc_...",
  "memoryDocumentVersionId": "memver_...",
  "activeEntryIds": ["mem_..."],
  "revokedEntryIds": []
}
```

Validation failure output:

```json
{
  "workspaceId": "ws_...",
  "status": "memory_failed",
  "patchApplicationId": "mempatch_...",
  "reason": "memory_entry_missing_source_reference",
  "recoverability": "retry_after_prompt_or_schema_fix"
}
```

Rules:

- Must build Memory Patch input from persisted records only.
- Must validate LLM output against `packages/contracts` before applying it.
- Must not create active memory entries without source references.
- Must render a new Memory Document version only after validation passes.
- Must call `MemoryIndexer.upsert()` after a valid version is applied.
- P0 `MemoryIndexer` is no-op and must not require Qdrant, Neo4j, or external
  graph/vector infrastructure.
