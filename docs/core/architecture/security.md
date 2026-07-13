# Security And Privacy Architecture

Status: Accepted
Owner: Security and product maintainers
Last Updated: 2026-07-12
Applies To: Conversation sources, provider calls, workspace model-call Trace, local traces, and UI copy
Depends On: ADR-007; ADR-018; ADR-022; `docs/core/product/PRD_general.md`; `docs/core/product/PRD_trace.md`
Blocks: Provider-backed changes and Trace S1--S6
Decision State: Accepted

## 1. Executive Summary

PersonaMemory handles uploaded conversations, derived profile memory, effective
model prompts, and model responses. These are sensitive data. Security controls
must prevent provider-secret leakage, raw-source leakage into inappropriate
surfaces, and a Trace view that converts sensitive debugging evidence into an
unauthorized export path.

## 2. Trust boundaries and ownership

Every workspace-scoped API route authenticates a user and calls
`requireWorkspaceOwnedByUser` before data resolution. For workspace model-call
Trace this existing ownership check is sufficient: an authenticated owner may
view effective prompt/persona/user input and model output as sensitive debugging
data. There is no extra owner/debug capability in 101.

Cross-workspace and unauthenticated calls return a typed no-data denial with no
model content or existence leak. Object-store keys, URIs, bucket names, and
credentials are never sent to the browser. The browser calls same-origin API
only; CSS masking and client-side filtering are not security controls.

## 3. Model-call redaction contract

`model-call-redaction.v1` is mandatory at two server boundaries:

1. Before an actual provider request/response/error is serialized, measured,
   persisted in the event/outbox, or sent to MinIO.
2. Again immediately before a Trace API response is returned, including a
   recovery/canonical record and a sanitized provider error.

The redactor recursively removes or replaces:

- API keys, authorization and bearer values, cookies, tokens other than token
  usage counters, credentials, secrets, and passwords;
- database/Redis/other connection strings and URLs;
- environment maps/dumps and configured secret values, without printing those
  values while configuring the redactor;
- data URLs, raw request headers, and equivalent provider configuration blobs.

The response schema permits provider-reported token usage and model parameters
when actually sent/reported. It does not make headers, environment values, or
storage metadata observable. Error messages receive the same redaction and are
bounded; a failed request retains available sanitized input but never invents
output.

Effective prompts, retrieved memory, persona supply, user messages, and model
output are not blanket-redacted from a workspace owner's Trace detail. They are
the intended sensitive evidence. The page carries a persistent bilingual
sensitive-model-data notice; the timeline itself does not summarize their
content.

## 4. Storage, retention, and local diagnostics

ADR-022 makes Postgres event/outbox rows the write truth, immutable per-call
objects recovery/checksum copies, and `${workspaceId}/trace/events.json` the
eventual canonical read snapshot. Every retained canonical event embeds its
complete redacted logical input/output record. Object storage is not a direct
web read boundary and is not a transaction authority.

Complete redacted model-call bodies are retained for 14 days by `startedAt`.
Before deletion the canonical snapshot publishes a body-free retention
range/count/reason; only then can the recovery object and DB/outbox body be
deleted. A cleanup failure stays visible and retryable but never makes expired
content readable again. Workspace purge covers active snapshots, immutable
copies, outbox/event records, and the body-free retention accumulator.

Local `.persona/traces/` diagnostics remain disabled by default, redacted,
git-excluded, and non-authoritative. They may never bypass product ownership,
retention, or provider-secret rules.

## 5. Provider and external-data boundaries

Provider keys are checked without printing values; Postman and fixtures contain
no secrets. Provider-backed implementation verifies the active `TEXT_BASE_URL`,
`TEXT_ENDPOINT_ID`, and `TEXT_API_KEY` presence without disclosure, then uses
`pnpm local:provider:check` as an independent authenticated provider gate.

Chat-memory RAG sends derived memory text to the configured embedding provider
under ADR-018. Vectors remain rebuildable infrastructure and never enter the
PersonaDocument hash. Embedding/probe calls without a workspace context do not
appear as workspace model-call events.

## 6. Acceptance tests

- Nested credentials, headers, data URLs, connection strings, environment maps,
  configured-secret values, and error strings are redacted before capture and
  before response; token usage stays available.
- An owner can read their sensitive effective model detail; an unauthenticated
  or foreign workspace request has no content-bearing DOM/API field.
- No Trace API or web proxy leaks an ArtifactStore URI/key or uses direct
  MinIO credentials.
- A recovery-copy, canonical snapshot, retention failure, and legacy route
  cannot reintroduce unredacted material.
- Profile Preview continues to exclude raw source text and quote-bearing fields;
  chat transcript import remains explicit and policy-gated.

## 7. Related Docs

- `docs/core/decisions/ADR-007-trace-console-read-only.md`
- `docs/core/decisions/ADR-022-workspace-model-call-observability.md`
- `docs/core/techstack/07-trace-console-local-workspaces.md`
- `docs/core/techstack/09-testing-quality-gates.md`
