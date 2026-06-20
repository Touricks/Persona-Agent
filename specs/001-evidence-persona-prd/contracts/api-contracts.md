# API Contracts: Judgment Transfer Console MVP

## Contract Style

Source runtime schemas should live in `packages/contracts` as Zod schemas. This
file records the route-level contract shape for implementation tasks.

## Enums

### WorkflowStatus

```text
workspace_draft
source_uploaded
timeline_normalizing
timeline_ready
binding_required
binding_complete
cards_extracting
cards_review_required
answer_ready
answer_generating
answer_complete
correction_available
memory_updating
memory_ready
evidence_gap_recorded
upload_failed
timeline_failed
cards_failed
answer_failed
memory_failed
```

### ProductRole

```text
ideal_role
user
others
```

### AnswerMode

```text
direct
applied
bounded
no_answer
```

### CardReviewStatus

```text
proposed
accepted
edited
disabled
deferred
```

## Routes

### Create Workspace

`POST /api/workspaces`

Request:

```json
{
  "displayName": "Mentor learning space",
  "primaryLanguage": "zh-CN",
  "selfOrientation": "optional user-provided assumption",
  "targetOrientation": "optional user-provided assumption",
  "orientationNotes": "optional free text"
}
```

Response:

```json
{
  "workspaceId": "ws_...",
  "workflowStatus": "workspace_draft",
  "orientationAssumptions": {
    "selfOrientation": "optional user-provided assumption",
    "targetOrientation": "optional user-provided assumption",
    "orientationNotes": "optional free text",
    "assumptionLabel": "user_provided_assumption",
    "evidenceOverrideAllowed": false
  }
}
```

### Upload Source Document

`POST /api/workspaces/{workspaceId}/source-documents`

Request:

```json
{
  "fileName": "wechat-demo.txt",
  "sourceKind": "wechat_txt",
  "text": "raw transcript text"
}
```

Response:

```json
{
  "sourceDocumentId": "src_...",
  "workflowStatus": "source_uploaded",
  "normalizationJobId": "job_..."
}
```

### Get Timeline Review

`GET /api/workspaces/{workspaceId}/timeline`

Response:

```json
{
  "workspaceId": "ws_...",
  "workflowStatus": "timeline_ready",
  "sourceSpeakers": ["Alice", "Bob"],
  "messages": [
    {
      "id": "msg_...",
      "sequenceIndex": 0,
      "sourceSpeakerLabel": "Alice",
      "sourceText": "message text",
      "timestamp": "2026-06-19T10:00:00.000Z",
      "sourceStartOffset": 0,
      "sourceEndOffset": 25,
      "parseConfidence": 0.91
    }
  ],
  "warnings": []
}
```

### Submit Speaker Binding

`PUT /api/workspaces/{workspaceId}/speaker-bindings`

Request:

```json
{
  "bindings": [
    {
      "sourceSpeakerLabel": "Alice",
      "role": "ideal_role",
      "displayLabel": "Mentor"
    },
    {
      "sourceSpeakerLabel": "Bob",
      "role": "user",
      "displayLabel": "Me"
    }
  ]
}
```

Response:

```json
{
  "workflowStatus": "binding_complete",
  "cardExtractionJobId": "job_..."
}
```

### List Attitude Cards

`GET /api/workspaces/{workspaceId}/attitude-cards`

Response:

```json
{
  "workflowStatus": "cards_review_required",
  "cards": [
    {
      "id": "card_...",
      "title": "Prioritizes evidence before advice",
      "claim": "The target speaker tends to ask for concrete evidence before giving guidance.",
      "category": "decision_style",
      "supportKind": "inferred_pattern",
      "confidence": 0.82,
      "reviewStatus": "proposed",
      "evidenceSpanIds": ["ev_..."]
    }
  ]
}
```

### Review Attitude Card

`PATCH /api/workspaces/{workspaceId}/attitude-cards/{cardId}`

Request:

```json
{
  "reviewStatus": "accepted",
  "userEditedClaim": null
}
```

Response:

```json
{
  "cardId": "card_...",
  "reviewStatus": "accepted",
  "workflowStatus": "answer_ready"
}
```

### Ask Transfer Question

`POST /api/workspaces/{workspaceId}/transfer-questions`

Request:

```json
{
  "questionText": "How should I prepare for a similar interview?"
}
```

Response:

```json
{
  "questionId": "q_...",
  "workflowStatus": "answer_generating",
  "answerJobId": "job_..."
}
```

### Get Transfer Answer

`GET /api/workspaces/{workspaceId}/transfer-questions/{questionId}/answer`

Response:

```json
{
  "answerId": "ans_...",
  "answerMode": "bounded",
  "summary": "Based on reviewed patterns, prepare by first identifying concrete evidence...",
  "usedCardIds": ["card_..."],
  "citedEvidenceSpanIds": ["ev_..."],
  "boundaries": ["Evidence supports interview preparation style, not hiring outcome prediction."],
  "workflowStatus": "answer_complete"
}
```

### Create Correction Guidance

`POST /api/workspaces/{workspaceId}/answers/{answerId}/feedback`

Request:

```json
{
  "feedbackType": "style_or_tone",
  "userDetails": "This should be framed as a weak pattern, not a strong rule."
}
```

Response:

```json
{
  "feedbackEventId": "fb_...",
  "correctionId": "corr_...",
  "status": "active",
  "workflowStatus": "memory_updating",
  "memoryWriteJobId": "job_..."
}
```

### Get Correction Guidance

`GET /api/workspaces/{workspaceId}/corrections`

Response:

```json
{
  "corrections": [
    {
      "id": "corr_...",
      "answerId": "ans_...",
      "feedbackEventId": "fb_...",
      "correctionKind": "too_certain",
      "structuredGuidance": "Treat this pattern as weak unless direct evidence is cited.",
      "status": "active"
    }
  ]
}
```

### Revoke Correction Guidance

`PATCH /api/workspaces/{workspaceId}/corrections/{correctionId}`

Request:

```json
{
  "status": "revoked"
}
```

Response:

```json
{
  "correctionId": "corr_...",
  "status": "revoked",
  "memoryWriteJobId": "job_..."
}
```

### Get Memory Document

`GET /api/workspaces/{workspaceId}/memory/document`

Response:

```json
{
  "workflowStatus": "memory_ready",
  "indexerMode": "noop",
  "document": {
    "id": "memdoc_...",
    "workspaceId": "ws_...",
    "currentVersionId": "memver_...",
    "status": "active",
    "createdAt": "2026-06-20T10:00:00.000Z",
    "updatedAt": "2026-06-20T10:00:00.000Z"
  },
  "version": {
    "id": "memver_...",
    "workspaceId": "ws_...",
    "memoryDocumentId": "memdoc_...",
    "renderedMarkdown": "# Memory Document\n\n## Judgment Patterns\n...",
    "entryIds": ["mem_..."],
    "createdAt": "2026-06-20T10:00:00.000Z"
  },
  "entries": [
    {
      "id": "mem_...",
      "workspaceId": "ws_...",
      "kind": "correction",
      "status": "active",
      "content": "Frame this as bounded guidance unless direct evidence is cited.",
      "sourceRefs": [{ "type": "correction_guidance", "id": "corr_..." }],
      "confidence": 0.82,
      "embeddingText": "Avoid overstating weak patterns...",
      "graphHints": [],
      "createdAt": "2026-06-20T10:00:00.000Z",
      "updatedAt": "2026-06-20T10:00:00.000Z"
    }
  ]
}
```

### List Evidence Gaps

`GET /api/workspaces/{workspaceId}/evidence-gaps`

Response:

```json
{
  "workspaceId": "ws_...",
  "gaps": [
    {
      "id": "gap_...",
      "workspaceId": "ws_...",
      "questionId": "q_...",
      "questionText": "What will the weather be tomorrow?",
      "normalizedQuestion": "what will the weather be tomorrow",
      "answerMode": "no_answer",
      "status": "open",
      "similarQuestionCount": 2,
      "createdAt": "2026-06-20T10:00:00.000Z",
      "updatedAt": "2026-06-20T10:00:00.000Z"
    }
  ]
}
```

## Error Contract

All user-visible failures should return:

```json
{
  "error": {
    "code": "timeline_failed",
    "message": "Could not parse this transcript into a usable timeline.",
    "recoverability": "retry_or_upload_new_file",
    "details": []
  }
}
```
