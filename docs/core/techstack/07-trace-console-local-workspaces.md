# Architecture 07: Workspace Model-Call Trace and Local Developer Artifacts

Status: Accepted
Owner: API, worker, web, and architecture maintainers
Last Updated: 2026-07-13
Applies To: Workspace Trace routes, model-call persistence, MinIO artifacts, and local `.persona/traces/`
Depends On: ADR-007; ADR-022; `docs/core/architecture/security.md`
Implemented By: 101 S1--S6 workspace model-call observability baseline
Decision State: Accepted

## 1. Purpose

Trace is the workspace's read-only **model-interaction observatory**. It answers
what an authorized owner sent to a model, what the model returned, and the
timing, status, usage, and effective prompt identity of that request attempt.
It is not a general workflow dashboard and it is not `/test` under another
name.

The one product hierarchy is:

```text
workspace -> model-call timeline (startedAt DESC) -> one model-call detail
```

Import, binding, candidate verification, profile-build progress, merge/version,
chat business state, queue/worker state, and generic audit issues do not appear
in this Trace timeline, filter set, metric strip, or detail pane. A future
Workspace Operations/Audit feature may use a separately specified route; it is
not a fallback screen or source for Trace.

## 2. Fixed data architecture

ADR-022 defines three non-interchangeable layers:

```text
provider attempt
  -> workspace_model_call_events + capture outbox (Postgres write truth)
  -> immutable per-call recovery object (MinIO verification copy)
  -> serialized projector
  -> ${workspaceId}/trace/events.json (eventual canonical read snapshot)
  -> ownership-checked API -> Trace UI
```

The object store does not append JSON/JSONL. A single projector holds the
per-workspace PostgreSQL advisory lock, writes an immutable generation, then
replaces the whole canonical object. A canonical event contains its own complete
server-redacted logical input/output record; it may not be a metadata row plus
a storage pointer. The generic `ArtifactStore.put()` overwrite API is not
sufficient for immutable objects: `ArtifactStore` now provides a general checksum-verified
`putIfAbsent` API for both recovery copies and deterministic projector
generations. Only the advisory-lock-serialized canonical pointer may use
intentional replacement.

The locked bounds are: 2 MiB maximum redacted complete event, 64 MiB canonical
snapshot, warning at 48 MiB, and a rolling 14-day complete-record retention
window. An over-limit event becomes visible
`capture_size_limit_exceeded` metadata with no clipped body. An over-limit
snapshot retains the previous complete generation and reports
`snapshot_capacity_exceeded`; it does not silently partition, window, or drop
events. Any partition proposal requires a new ADR and contract.

## 3. Canonical product contracts

The only Trace routes after clean cutover are:

```text
GET /api/workspaces/:workspaceId/trace/model-calls
GET /api/workspaces/:workspaceId/trace/model-calls/:modelCallId
/workspaces/:workspaceId/trace
/workspaces/:workspaceId/trace/model-calls/:modelCallId
```

The list is metadata/cursor based and ordered by `startedAt DESC, modelCallId
DESC`; the detail is a server-side read of the canonical logical record. It
never returns an object-store URI/key. A pending, stale, capacity-exceeded,
retention-expired, or capture-size event returns a typed availability envelope
instead of fabricated data or a false empty result.

Each complete event carries provider/model/surface, exact `startedAt` and
`completedAt`, `durationMs`, terminal status, provider usage/parameters when
reported, actual redacted effective input/output, and prompt identity:
`promptTemplateId`, `promptVersion`, `contentHash`, `experimentArm`, plus
contract/supply-layout/schema identities. Missing provider usage is “not
reported”, never zero. Provider retries are separate attempts/events.

## 4. Clean cutover, not compatibility

New Trace has no backfill/fallback read of `persona_chat_model_call_refs`,
`provider_traces`, old per-call artifacts, or old nested Trace API responses.
Those are inert history after cutover until a consumer scan permits physical
drop; they cannot be a parallel truth.

The S3 clean-cutover scan covered producers and consumers in DB repositories,
worker, API, Next proxies/routes, web, tests, scripts, READMEs, and core docs.
Each finding was marked `remove`, `replace`, or `inert-history`; no
compatibility redirect/read was retained. The business dependencies on legacy
Trace reads were replaced before deletion:

- Profile Build first moves to
  `GET /api/workspaces/:workspaceId/profile-builds/:profileBuildRunId/status`.
- Persona Chat context first moves to
  `GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/context`.

They are domain reads with narrow business DTOs, not renamed Trace proxies and
not a place to expose model input/output. Their API/proxy/web gates precede
legacy Trace deletion.

## 5. Local developer artifacts

Local `.persona/traces/` remains an optional developer-only diagnostic mirror:

```text
{PERSONA_LOCAL_WORKSPACE_DIR}/.persona/traces/
├── model-calls.jsonl
└── dialogue/{timestamp}/
    ├── manifest.json
    ├── source.json
    └── canonical-messages.jsonl
```

It is disabled by default, redacts secrets, is excluded from git, creates no
product truth, and cannot substitute for the Postgres/outbox/canonical snapshot
protocol. Local failure never changes provider response semantics.

`.persona/documents/` remains a debug/template workspace only. Its presence
does not create product data and it must be marked `localDebugOnly: true`.

## 6. Prompt and health boundaries

The S5 prompt reset ran only after Chat 098 and 099 each received
reviewer-accepted real-provider completion evidence. It froze the five current
effective prompt surfaces as byte-equivalent canonical v1, physically removed
non-current prompt sources, left behavior identities independent of the version
string, and records `baseline` for an unassigned experiment arm. No A/B traffic
allocation, editor, replay, or export belongs here.

`/api/system/health` is cheap liveness. `/api/system/ready` additionally
requires a fresh object-store canary and capture/projector writer heartbeats
when trace capture is enabled. The canary uses a unique key and performs
put/get/hash/delete/absence; provider verification remains the independent
`pnpm local:provider:check` gate.

## 7. Quality gates

- Trace has GET-only product routes, no DTO builder, retry/replay/editor, or
  browser-to-MinIO access.
- Concurrent same-workspace projections cannot lose events; different
  workspaces may project concurrently.
- Every retained snapshot event has a full redacted record; capacity and
  retention conditions are explicit and visible.
- Owner access is server-authorized and server-redacted at capture and response
  boundaries.
- Browser acceptance covers the model-only timeline/detail at 1440x900 and
  390x844, including loading, empty, succeeded, failed, capacity, retention,
  unavailable, keyboard, and no-horizontal-overflow states.

## 8. d064 implementation acceptance (2026-07-12 to 2026-07-13)

- `/api/system/ready` reported Postgres, Redis, capture writer, projector
  writer, and object-store canary ready; the independent provider gate returned
  HTTP 200 with terminal `completed`.
- An explicit 32-byte MinIO canary proved put/get/body-and-SHA verification,
  delete, and post-delete absence in `persona-memory-d064`.
- Real canonical-v1 evidence included Chat retrieval
  `wmc_0910de04-8e4c-43c6-a304-2bde559f4d5c`, Chat final reply
  `wmc_f9b2a1b5-f61d-43cb-8c4e-33f14a84a620`, and Profile merge
  `wmc_d6330a47-e01e-4594-b885-de92a48dcfdb`. The first merge attempt
  `wmc_05f32686-c5f6-4670-bd3e-ed4b9787d763` timed out and remains a separate
  failed event before the successful retry.
- The accepted canonical object was generation 52 with 26 events, 393,790
  bytes, and SHA-256
  `b9478421c3c90119d7df7c404538ec8245a1cb18d76a0553b11f615c023d93a3`;
  DB projection state, immutable recovery-copy checksums, and the canonical
  snapshot agreed.
- Independent Browser acceptance passed the canonical list/detail in English
  and Chinese at 1440x900 and 390x844. Mobile navigation participates in
  layout flow, the actual model reply is promoted above raw provider
  diagnostics, raw diagnostics are explicitly labelled and collapsed by
  default, and failed attempts do not fabricate output.
