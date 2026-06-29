# Contract: Workbench Data-Backed Fields API

This contract is the planning source for `packages/contracts/src/v8/workbench-api.ts`.

## GET /api/workspaces/{workspaceId}/workbench/personas/{personId}/readiness

Returns the data-backed state needed by formal persona profile and answer pages.

### Response 200

```json
{
  "data": {
    "workspaceId": "ws_001",
    "personId": "person_001",
    "editableFields": ["question"],
    "blockers": [
      {
        "code": "binding_incomplete",
        "module": "SpeakerPersonBinding",
        "message": "Target speaker binding is incomplete.",
        "recoverability": "user_action_required"
      }
    ],
    "sourceDocuments": [
      {
        "sourceDocumentId": "src_001",
        "rawTextHash": "sha256:...",
        "status": "accepted",
        "importQualityStatus": "passed",
        "createdAt": "2026-06-28T00:00:00.000Z"
      }
    ],
    "bindingSummary": {
      "totalSpeakers": 2,
      "confirmedCount": 1,
      "unknownCount": 0,
      "ignoredCount": 0,
      "unresolvedSpeakerLabels": ["Speaker B"]
    },
    "analysisLenses": [
      {
        "analysisLensId": "lens_001",
        "name": "Default lens",
        "targetPersonIds": ["person_001"]
      }
    ],
    "evidencePipeline": {
      "windowCount": 3,
      "providerTraceCount": 3,
      "validatedObservationCount": 5,
      "rejectedObservationCount": 1,
      "evidenceRefCount": 8,
      "personEvidenceIndexCount": 8,
      "latestProviderStatus": "schema_valid"
    },
    "personaHead": {
      "activeCommitId": "commit_002",
      "updatedAt": "2026-06-28T00:05:00.000Z"
    },
    "versions": [
      {
        "personaCommitId": "commit_002",
        "commitNumber": 2,
        "trigger": "source_merge",
        "createdAt": "2026-06-28T00:05:00.000Z",
        "isActiveHead": true,
        "hasPersonaDocument": true,
        "sourceDocumentIds": ["src_001"],
        "summaryLabel": "v2 active"
      }
    ],
    "activeDocument": {
      "personaCommitId": "commit_002",
      "available": true,
      "generatedAt": "2026-06-28T00:05:00.000Z"
    },
    "answerDefaults": {
      "policyVersion": "answer-policy-v1",
      "commitSelector": {
        "kind": "active_head",
        "personaCommitId": "commit_002"
      }
    },
    "fieldBindings": [
      {
        "fieldName": "question",
        "ownerModule": "Answer",
        "routeScope": "formal_answer",
        "treatment": "editable_free_text",
        "suppliedBy": "user"
      },
      {
        "fieldName": "personaCommitId",
        "ownerModule": "PersonaRepositoryCommit",
        "routeScope": "formal_answer",
        "treatment": "selector",
        "suppliedBy": "versions"
      }
    ]
  }
}
```

### Error States

- `404 persona_not_found`: selected person does not exist in the workspace.
- `409 readiness_blocked`: request is valid, but formal actions are blocked by missing module state.

## GET /api/workspaces/{workspaceId}/workbench/personas/{personId}/evidence-trace

Returns read-only evidence trace data for a selected commit. The `personaCommitId` query parameter must be omitted for active head or match a returned `PersonaVersionOption`.

### Response 200

```json
{
  "data": {
    "workspaceId": "ws_001",
    "personId": "person_001",
    "personaCommitId": "commit_002",
    "observationRecords": [],
    "evidenceRefs": [],
    "evidenceWindows": [],
    "providerTraces": [],
    "timelineMessages": [],
    "sourceDocuments": []
  }
}
```

## POST /api/workspaces/{workspaceId}/workbench/personas/{personId}/commit-runs

Starts or executes a data-backed persona commit run. The request accepts selectors and action intent only; it does not accept snapshot seeds, evidence refs, quotes, source hashes, provider output, or pipeline manifests.

### Request

```json
{
  "sourceDocumentId": "src_001",
  "analysisLensId": "lens_001",
  "trigger": "source_merge"
}
```

### Response 200

```json
{
  "data": {
    "commit": {
      "id": "commit_003",
      "commitNumber": 3
    },
    "head": {
      "activeCommitId": "commit_003"
    },
    "documents": [
      {
        "personId": "person_001",
        "personaCommitId": "commit_003"
      }
    ],
    "readiness": {
      "workspaceId": "ws_001",
      "personId": "person_001",
      "editableFields": ["question"]
    }
  }
}
```

### Rejected Request Fields

The formal commit-run contract must reject these client-supplied fields:

- `snapshotSeeds`
- `sourceManifest`
- `pipelineManifest`
- `sourceHash`
- `evidenceRefId`
- `evidenceRefs`
- `observationRecords`
- `providerOutput`
- `quote`
- `timelineMessages`
- `createdAt`

## POST /api/workspaces/{workspaceId}/persona-answers

The existing answer endpoint remains the execution route. Formal workbench usage is restricted to this subset:

### Formal request subset

```json
{
  "personId": "person_001",
  "personaCommitId": "commit_002",
  "question": "How should I frame the rollout recommendation?",
  "policyVersion": "answer-policy-v1"
}
```

### Formal request restrictions

- `question` is the only free custom text.
- `personaCommitId`, when present, must come from readiness `versions`.
- `requestedMode` is not sent by formal workbench UI.
- Bounded and no-answer behavior is returned by policy/critic.

## UI Field Governance Contract

Formal routes must satisfy this invariant:

```json
{
  "formalAnswerEditableFreeTextFields": ["question"],
  "formalProfileManualDtoBuildersAllowed": false,
  "testAuditManualDtoBuildersAllowed": true
}
```

Automated tests should assert the invariant by checking shared contracts and rendered formal workbench pages.
