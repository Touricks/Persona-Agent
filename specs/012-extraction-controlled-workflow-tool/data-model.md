# Data Model: Extraction as Controlled Workflow Tool

## ProfileExtractionSignalSet

- `signals`: parsed provider candidate profile patch signals.
- `warnings`: provider output warnings that remain trace-only until backend verification.

## ProviderTrace

- `id`: DB-generated trace id.
- `workspaceId`: workspace boundary.
- `profileBuildRunId`: optional build run link.
- `providerSurfaceId`: `profile.extract.signal.v1`.
- `promptTemplateId`: registered prompt id.
- `jsonSchemaId`: registered provider response schema id.
- `policyVersion`: registry policy version.
- `modelRef`: endpoint/model ref without API key.
- `requestHash`: deterministic hash of redacted request input.
- `redactedRequest`: no secrets, bounded source/message summary.
- `redactedResponse`: bounded provider output summary.
- `parseStatus`: `parsed`, `rejected`, or `failed`.
- `rejectionReason`: redacted parse/provider failure reason.
- `tokenUsage`: provider token usage summary.
- `latencyMs`: provider latency.
- `createdAt`: DB timestamp.

## ProfileExtractionProvider

- External boundary interface used by worker service.
- Accepts registered prompt/schema metadata and request context.
- Returns parsed JSON, redacted response summary, token usage, latency, and response id.

## Boundary Rules

- Extraction writes provider traces and workflow step/toolcall summaries only.
- Extraction does not write `evidence_refs`, `observation_records`, `persona_documents`, `persona_version_commits`, or `persona_heads`.
- Provider output remains candidate data until backend verification and merge tasks.
