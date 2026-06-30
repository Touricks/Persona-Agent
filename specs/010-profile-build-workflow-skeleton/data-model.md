# Data Model: Profile Build Workflow Skeleton

## StartProfileBuildRequest

- `sourceDocumentIds`: source documents selected for the build.
- `targetRoleIds`: target roles that may own PersonaDocuments in later tasks.
- `contextRoleIds`: context roles allowed as relationship counterparts.
- `otherRoleIds`: roles excluded from profile memory.
- `policyVersion`: backend policy version.
- `promptVersion`: prompt/tool surface version.
- `modelRef`: optional model reference for trace readiness.

## ProfileBuildRun

- `id`: repository-generated run id.
- `workspaceId`: workspace tenant boundary.
- `sourceDocumentIds`: selected source ids.
- `targetRoleIds`: selected target role ids.
- `contextRoleIds`: selected context role ids.
- `otherRoleIds`: selected other role ids.
- `status`: `queued`, `running`, `completed`, `completed_no_delta`, `failed`, or `cancelled`.
- `policyVersion`: policy version used to prepare the run.
- `promptVersion`: prompt/tool surface version used to prepare the run.
- `modelRef`: optional model reference.
- `resultSummary`: backend summary object.
- `warnings`: backend warnings.
- `createdAt`: DB timestamp.
- `updatedAt`: DB timestamp.

## ProfileBuildStep

- `id`: deterministic or repository-generated step id.
- `workspaceId`: workspace tenant boundary.
- `profileBuildRunId`: parent run id.
- `stepName`: workflow step name.
- `status`: `queued`, `running`, `succeeded`, `rejected`, `failed`, or `skipped`.
- `inputRef`: redacted input references.
- `outputSummary`: redacted output summary.
- `errorSummary`: optional redacted failure summary.
- `startedAt`: optional DB timestamp.
- `finishedAt`: optional DB timestamp.
- `createdAt`: DB timestamp.

## WorkflowToolCall

- `id`: deterministic skeleton toolcall id.
- `workspaceId`: workspace tenant boundary.
- `profileBuildRunId`: parent run id.
- `toolName`: controlled workflow tool name.
- `toolKind`: architecture tool kind.
- `inputSummary`: redacted input summary.
- `outputSummary`: redacted output summary.
- `status`: skeleton tool status.
- `idempotencyKey`: unique workspace-scoped key.
- `createdAt`: DB timestamp.

## QueueOutboxRow

- `id`: repository-generated outbox id.
- `workspaceId`: workspace tenant boundary.
- `queueName`: `profile-build`.
- `jobName`: `start_profile_build`.
- `jobId`: deterministic BullMQ job id from queue registry.
- `payload`: typed `StartProfileBuildPayload`.
- `status`: `pending` at creation.

## Boundary Rules

- Starting a build does not create PersonaVersionCommit, PersonaDocument, PersonaHead, provider traces, evidence refs, or observations.
- Worker skeleton writes only run status, step rows, and workflow toolcall skeleton rows.
- Confirmed speaker bindings and role class checks gate the run before queue intent is written.
