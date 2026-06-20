# Workflow State Machine

Status: draft
Owner: Backend/Contracts/Data Owner
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `../../PRD.md`, `../architecture/module-map.md`
Blocks: `packages/contracts` workflow schemas
Decision State: proposed

The web app, API, worker, and tests should share one workflow status vocabulary.
The canonical enum should live in `packages/contracts`.

## Workspace Status

| Status                  | Meaning                                            | Entered By | Allowed Next                                                |
| ----------------------- | -------------------------------------------------- | ---------- | ----------------------------------------------------------- |
| `workspace_draft`       | Workspace exists but has no source document.       | API        | `source_uploaded`                                           |
| `source_uploaded`       | Raw source is persisted and waiting for parse.     | API        | `timeline_normalizing`, `upload_failed`                     |
| `timeline_normalizing`  | Worker is parsing into speaker-neutral timeline.   | Worker     | `timeline_ready`, `timeline_failed`                         |
| `timeline_ready`        | Timeline and source speakers are reviewable.       | Worker     | `binding_required`                                          |
| `binding_required`      | User must bind `ideal_role` and `user`.            | API/Web    | `binding_complete`                                          |
| `binding_complete`      | Speaker roles are confirmed.                       | API        | `cards_extracting`                                          |
| `cards_extracting`      | Worker is proposing evidence-backed cards.         | Worker     | `cards_review_required`, `cards_failed`                     |
| `cards_review_required` | Cards are available for accept/edit/disable/defer. | Worker/Web | `answer_ready`                                              |
| `answer_ready`          | At least one usable reviewed card exists.          | API/Web    | `answer_generating`                                         |
| `answer_generating`     | System is producing transfer answer.               | API/Worker | `answer_complete`, `answer_failed`, `evidence_gap_recorded` |
| `answer_complete`       | Answer has mode, cards, and citations.             | API/Worker | `correction_available`, `answer_generating`                 |
| `correction_available`  | User can save correction guidance.                 | Web/API    | `memory_updating`, `answer_ready`, `cards_review_required`  |
| `memory_updating`       | Worker is validating and applying a Memory Patch.  | API/Worker | `memory_ready`, `memory_failed`                             |
| `memory_ready`          | Memory Document version and active entries exist.  | Worker     | `answer_ready`, `answer_generating`, `memory_updating`      |
| `evidence_gap_recorded` | Question cannot be safely answered yet.            | API/Worker | `memory_updating`, `answer_ready`                           |

## Failure Statuses

| Status            | Meaning                                        | Recovery                                   |
| ----------------- | ---------------------------------------------- | ------------------------------------------ |
| `upload_failed`   | Source upload rejected or could not persist.   | Re-upload.                                 |
| `timeline_failed` | Parser could not produce usable timeline.      | Fix parser or upload a different fixture.  |
| `cards_failed`    | Extraction failed or returned invalid schema.  | Retry job or update extraction policy.     |
| `answer_failed`   | Provider/runtime failure blocked answer.       | Retry or inspect provider diagnostics.     |
| `memory_failed`   | Memory Patch validation or application failed. | Retry after prompt, schema, or source fix. |

## Guards

- Transfer answer is blocked until speaker binding includes both `ideal_role` and `user`.
- Normalization must not assign `ideal_role`, `user`, or `others`.
- Disabled cards must not be used in transfer answers.
- Personality orientation may shape explanation framing but cannot override evidence.
- `no_answer` and `bounded` are valid successful answer modes, not generic failures.
- Memory Patch output must pass schema validation before a new Memory Document
  version becomes active.
- Active memory entries must retain source references; revoked or superseded
  entries must not be retrieved for future answers.
- P0 MemoryIndexer calls must use a no-op adapter and must not require Qdrant or Neo4j.

## Answer Modes

| Mode        | Use When                                                            |
| ----------- | ------------------------------------------------------------------- |
| `direct`    | The source evidence directly supports the answer.                   |
| `applied`   | Reviewed cards can be applied to a similar new situation.           |
| `bounded`   | Evidence supports directional guidance but not a strong conclusion. |
| `no_answer` | Safe transfer is not possible with current evidence.                |

## Contract Placement

Initial contract targets:

- `packages/contracts/src/index.ts`: exported enums and schemas.
- `apps/api/src/app.ts`: route responses use contract schemas.
- `apps/worker/src/worker.ts`: job outputs use contract schemas.
- `apps/web`: UI gates render based on workflow status, not ad hoc booleans.
- `packages/persona-core`: memory retrieval, patch policy, and indexer boundary.
