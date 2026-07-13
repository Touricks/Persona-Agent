# ADR-022: Workspace Model-Call Observability Uses DB/Outbox Truth and an Eventual Canonical Snapshot

Status: Accepted
Owner: Architecture, API, worker, and security maintainers
Last Updated: 2026-07-13
Applies To: All workspace-owned provider/model request attempts; Trace API, worker capture/projector, ArtifactStore, and prompt identity
Depends On: ADR-007; `docs/core/techstack/07-trace-console-local-workspaces.md`; `docs/core/architecture/security.md`
Implemented By: S1--S6 of `docs/draft/101-chat-model-observability-baseline/GOAL.md`
Decision State: Accepted

## Context

The former Trace Console mixes business-workflow audit rows with a Chat-only
model-call reference table. Its object payloads may be missing or truncated,
its `created_at` is not provider dispatch time, and Profile Build has a second
`provider_traces` path. That cannot answer the product question: for every
provider request made for a workspace, what effective redacted input was sent,
what came back, and when did the attempt happen?

MinIO/S3 can atomically replace one object but cannot atomically append a
shared JSON/JSONL file. A browser must also never receive an object key or
storage credential. The product decision is a clean cutover: new Trace has no
backfill or fallback reader for `persona_chat_model_call_refs`,
`provider_traces`, or their old objects.

## Decision

### 1. One event, three fixed authorities

One `WorkspaceModelCallEvent` represents exactly one provider request attempt.
Provider retries allocate a new `modelCallId`; they are separate timeline rows.
Only an operation carrying a real `workspaceId` may create such an event.
Capability probes and startup/provider health calls have no synthetic
`workspaceId` and never enter a workspace timeline.

The following roles are fixed:

| Store | Fixed role | Not allowed to be |
| --- | --- | --- |
| `workspace_model_call_events` plus `workspace_model_call_capture_outbox` | Postgres write truth for metadata, ordering, authorization, logical record, retry state, and projection intent | A Chat-specialized table or a cache |
| `${workspaceId}/trace/model-calls/${modelCallId}.json` | Immutable recovery/checksum copy of the same complete redacted logical record | The only readable payload or an overwrite target |
| `${workspaceId}/trace/events.json` | Eventual canonical workspace read snapshot, containing each retained complete logical record inline | An append log, transaction source, or metadata/reference-only manifest |

Every complete retained `events.json` element directly embeds the redacted
effective input and output. A per-call object is never a substitute for that
body. `events.json` is written only by the serialized projector; no caller may
perform a get-append-put sequence or write it directly.

### 2. Event contract, limits, retention, and capacity escalation

All byte measurements below are UTF-8 bytes of a deterministic JSON encoding
*after* capture-time redaction and before compression. These values are S0
implementation constants, not configurable product knobs.

| Parameter | Locked value | Behaviour |
| --- | ---: | --- |
| Complete redacted logical-record limit | 2 MiB (2,097,152 bytes) | If exceeded, persist only an explicit `capture_size_limit_exceeded` metadata failure with `measuredBytes`, `limitBytes`, `startedAt`, model, and surface. Set `noCompleteRecordRetained=true`; do not clip input/output and do not write a recovery object or snapshot event. |
| Canonical `events.json` limit | 64 MiB (67,108,864 bytes) | The projector serializes the entire retained candidate before publishing. It publishes nothing when the limit is exceeded; the last complete canonical generation remains current. |
| Capacity warning threshold | 48 MiB (75% of snapshot limit) | Emit a `trace_snapshot_capacity_warning` metric/log and surface `warning` availability. This is not permission to drop or window events. |
| Complete-record retention | 14 days by `startedAt` | Full DB logical body/outbox body, recovery object, and canonical event remain readable for the inclusive rolling 14-day window. |
| Retention accumulator | Workspace lifetime, removed with workspace purge | It retains only aggregate expired range/count/reason, never event bodies, ids, prompts, outputs, or provider credentials; it lets the UI distinguish expiry from an empty history. |

The values choose a bounded sensitive-data window suitable for prompt iteration
while allowing a full 64 MiB materialized object to be read and checksummed in
one server process. The current repository has no production payload-volume
distribution, so the 2 MiB/64 MiB pair is deliberately conservative. It must
be re-evaluated from S6 measurements, but cannot be changed by an environment
variable or silently during implementation.

There is **no automatic partitioning in 101**. At a candidate above 64 MiB the
projection state is `snapshot_capacity_exceeded`, with candidate byte count,
retained range/count, and prior generation recorded. API/UI expose the stale
range and reason; they must never publish a partial replacement, newest-N
window, or payload-reference-only object. A partitioned representation needs a
new ADR and product/API contract proving that every retained event still has a
complete direct logical record. It is an escalation gate, not a hidden fallback.

### 3. Capture, immutable-copy, and projector protocol

1. The shared transport takes `startedAt` immediately before the actual
   `fetch`, and `completedAt` in every terminal success, HTTP failure, parse
   failure, timeout, abort, and transport-error path. `durationMs` is their
   difference; database insertion time is not a substitute.
2. A transport hook receives only the actual request and actual provider
   response/error, redacts it, measures it, and hands it to a bounded,
   best-effort capture coordinator. It never delays or fails a model response,
   job, or chat reply. Coordinator failure emits the redacted
   `model_call_capture_enqueue_failed` log/metric and health signal; it does
   not claim an event was recorded.
3. In one short Postgres transaction, the coordinator inserts the event
   metadata and a complete redacted logical-record outbox body. The unique
   idempotency key is `modelCallId`; an id collision with different content is
   a permanent capture fault. A retry request uses a new id. The same
   transaction coalesces `workspace_model_call_projection_jobs.desired_epoch`.
4. `ArtifactStore` provides a general `putIfAbsent(input)` immutable-create API;
   it is not a trace-recovery special case. It returns a `created` or `exists`
   disposition plus the stored reference, and both local and S3/MinIO adapters
   must implement create-if-absent semantics rather than an overwrite followed
   by a check. The capture worker claims at most 100 rows with `FOR UPDATE SKIP
   LOCKED` and a 30-second lease, then writes its immutable recovery object by
   that API. A pre-existing key is accepted only after a get/stat checksum
   equals the logical-record checksum; a different checksum is
   `immutable_payload_collision` and is never overwritten. The original
   overwrite-only `put()` was therefore extended before S2 capture/projector
   acceptance.
5. Recovery-copy failure leaves the complete DB logical record intact, marks
   the copy `missing` plus a retryable outbox error, and still permits the
   projector to publish the complete inline canonical event. A successful
   retry republishes its recovery-copy state. `payload_missing` never changes
   a retained event into a reference-only record.
6. A projector coalesces changed epochs and takes a session-scoped PostgreSQL
   advisory lock on the 64-bit hash of `workspace-model-call-projection:` plus
   `workspaceId`. It holds one dedicated pg connection and that lock across
   stable event selection, immutable generation write, canonical replacement,
   and projection-state update; `finally` releases it and connection loss also
   releases it. This is the sole same-workspace writer lock. Different
   workspaces project in parallel.
7. The projector orders the full retention set by `startedAt ASC, modelCallId
   ASC`. Its generation is exactly the locked job's `targetEpoch`, and its
   deterministic immutable key is
   `${workspaceId}/trace/events.generations/epoch-${targetEpoch}.json`; it may
   not contain a random id, timestamp, or only a content hash. Before any
   canonical replacement it serializes the candidate and computes its SHA-256,
   then calls the same general `ArtifactStore.putIfAbsent(input)` API. A newly
   created generation is accepted. An existing generation is a crash/retry
   resume only when its fetched/statted SHA-256 equals the candidate SHA-256.
   The same key with a different SHA-256 is terminal
   `immutable_generation_collision`: record expected/observed checksums and
   epoch, expose failed availability, and do **not** call canonical `put()`.
   Only a matching immutable generation permits the deliberately overwriteable
   canonical `events.json` replacement, after which DB state records
   generation/checksum/time. A crash before canonical replace leaves the old
   snapshot. A crash after replacement but before DB state is idempotently
   re-projected from DB/outbox truth. No lost event or partial JSON is
   acceptable.
8. Every new/changed projection job is eligible immediately; the projector
   polls at 1 second when idle. Retry delays are exactly 1s, 5s, 30s, 2m, and
   then 10m capped until a successful projection or retention removal. A lock
   miss requeues after 1s and is not a failure.

### 4. Availability envelope and retention deletion order

Under a healthy database, worker, and object store, a committed complete event
must reach canonical `events.json` within 15 seconds at p95 and 60 seconds at
p99. The API evaluates the fixed `desired_epoch_snapshot_at` of the outstanding
epoch against its own clock: before 60 seconds it is `pending`; from 60 seconds
up to (but not including) 15 minutes it is `stale`; at 15 minutes or after a
terminal collision/capacity fault it is `failed` with a typed reason. A retry
does not reset this timer by changing the epoch snapshot timestamp. The
metadata list may show a newly captured event before the snapshot catches up,
but its detail must return this typed availability and must not fabricate
input/output.

For expiry, the projector first records a pending retention range/count, then
publishes a generation which excludes expired complete records and includes
`availability.retention = { reason: "retention_expired", range, count }`.
Only after canonical replacement and DB projection-state commit may a cleanup
worker delete the immutable object and the DB/outbox body. It then deletes the
event metadata and increments the body-free per-workspace retention accumulator.
Delete failure is `retention_cleanup_failed`, remains retryable and visible,
and never restores expired content to an API response. Workspace purge deletes
the accumulator and all current/expired trace resources.

The list availability envelope has two independent facts: projection health
(`current`, `pending`, `stale`, `failed`, or `unavailable`) and a workspace
retention aggregate. On every list response, including a `current` response,
the server returns the latter at `availability.detail.retention` as:

```ts
{
  reason: "retention_expired" | null;
  unavailableCount: number;
  range?: { oldestStartedAt: string; newestStartedAt: string };
}
```

After cleanup it is read from the body-free retention accumulator, which is a
workspace-lifetime cumulative range/count. During the publish-before-cleanup
window it also reflects the just-published retention range/count. It contains
no call ID, hash, body, prompt, output, credential, object key, or claim about
an individual requested ID. Thus `current` says that the current retained
snapshot is available; it never says that the workspace has a complete history.

The canonical list query accepts only `cursor`, `limit`, `status`, `modelRef`,
`providerSurfaceId`, `from`, and `to`. `status` is an exact terminal status,
the model and surface fields are exact identifiers, and `from`/`to` are
inclusive ISO-8601 `startedAt` bounds with `from <= to`. Filtering occurs
before `startedAt DESC, modelCallId DESC` cursor pagination. The opaque cursor
is bound to the normalized filter tuple; reuse with different filters is a
typed `TRACE_CURSOR_FILTER_MISMATCH` 400 rather than a shifted page.

For an existing new-schema metadata row, a missing, invalid, scope-mismatched,
or record-mismatched canonical snapshot returns the normal detail availability
envelope with `record` omitted and a typed canonical code; it never falls back
to an outbox body, recovery object, or legacy source. A retained metadata row
may be identified as `retention_expired` only when its own known `startedAt`
falls in the canonical retention condition; otherwise a missing canonical
record is `canonical_snapshot_record_unavailable`, not guessed expiry.

After successful cleanup the metadata row is deliberately deleted. A detail
request for that old ID — indistinguishable from an arbitrary unknown ID because
the accumulator keeps no IDs or hashes — returns HTTP 404
`WORKSPACE_MODEL_CALL_NOT_FOUND`, not `retention_expired`. After workspace
ownership has passed, that 404 carries only the same workspace-level
`traceAvailability` aggregate as the list (no requested-ID assertion and no
content). The standard typed API error envelope therefore needs an optional
redacted `error.context.traceAvailability` field for this route. Cross-workspace
and unauthenticated requests do not receive that workspace context.

### 5. Security, ownership, and API boundaries

`requireWorkspaceOwnedByUser` is sufficient authorization for this self-use
product. It permits the owning authenticated user to inspect sensitive effective
prompt/persona/user input and model output. No owner/debug capability is added.
All Trace routes remain GET-only and the browser receives neither object-store
keys/URIs nor credentials.

`model-call-redaction.v1` runs twice: before persistence/measurement and again
on every API response. It recursively removes headers and fields named or
shaped as API keys, authorization, cookies, bearer values, tokens (except token
usage counters), credentials, secrets, passwords, connection strings, database
URLs, and environment maps; it also removes data URLs and any configured secret
value discovered in process configuration without logging that value. Sanitized
provider errors use the same pass. Client-side concealment is not a security
control.

### 6. Clean cutover and dependent business reads

The new canonical Trace routes are only:

```text
GET /api/workspaces/:workspaceId/trace/model-calls
GET /api/workspaces/:workspaceId/trace/model-calls/:modelCallId
```

Before removing a legacy Trace route, S3 must complete and record a
producer/consumer scan over old tables, object keys, API routes, Next proxies,
web routes/pages, workers, contracts, tests, package scripts, repository
`scripts/**`, `apps/web/scripts/**`, root `README.md`, module READMEs, and
docs. Every hit records its exact path, owner slice, execution status, and one
of `remove`, `replace`, or `inert-history`; no `keep-as-fallback`
classification is permitted. `inert-history` is only an unreachable historical
table/object/document, never a live import, route, script, test, redirect, or
shipped page. A page owned by S4 may be `replace` with execution status
`deferred-to-S4`, but it must not be labelled removed or inert, and S3 must not
claim web clean-cutover or Browser acceptance while it remains. New Trace never
reads/backfills `persona_chat_model_call_refs`, `provider_traces`, existing
trace artifacts, or legacy API responses. Physical table drop happens only
after this scan proves no non-Trace consumer remains.

The scan has a mandatory dependency that is easy to miss: today
`ProfileBuildPage` and `PersonaChatPage` consume legacy Trace read models as
business UI data. S3 must first replace them with dedicated, non-Trace,
workspace-owned business reads:

```text
GET /api/workspaces/:workspaceId/profile-builds/:profileBuildRunId/status
GET /api/workspaces/:workspaceId/persona-chat/sessions/:sessionId/messages/:userMessageId/context
```

Those DTOs may expose only their page's run/status or chat-context facts; they
must not proxy a legacy Trace envelope or reintroduce model input/output into
business pages. Only after their API/proxy/web tests pass may S3 delete the old
Trace nested readers, writers, routes, and redirects. This is replacement of a
business dependency, not compatibility for the new Trace.

### 7. Prompt v1 and health gates

Prompt reset was S5, not a side effect of model-call capture. It began only
after both Chat 098 and 099 separately received reviewer-accepted real-provider
completion evidence. S5 inventoried every provider surface, froze the
byte-equivalent current effective content as `v1`, recorded
`promptTemplateId`, `promptVersion`, `contentHash`, and immutable
`experimentArm` (`baseline` if unassigned), and removed every non-current
prompt source, export, config, and test fixture from the repository—not merely
its runtime references or an active-version map. It also removed
version-string runtime branches by separating contract/supply-layout/schema
identities. Future experiments begin at v2; `AI_PROMPT_OVERRIDES` is never
traffic assignment.

`/api/system/health` remains cheap API-process liveness and performs no MinIO
write. `/api/system/ready` is readiness: when trace capture is enabled it must
require fresh (<90 seconds) object-store canary success and fresh (<45 seconds)
capture/projector worker-writer heartbeats, in addition to normal API
dependencies. The canary runs every 30 seconds with a unique temporary key and
32 random bytes: put, get and byte/SHA-256 compare, delete, then `stat` until
absence (three attempts, 250ms apart). Any put/get/hash/delete/absence failure
is visible as unhealthy; a delete failure is `cleanup_failed`, never ignored.
The externally authenticated `pnpm local:provider:check` remains independent
and cannot be replaced by health, readiness, or a MinIO canary.

## Consequences

- S1--S4 were implemented after this ADR and the synchronized core documents
  were accepted. S3 completed the clean-cutover scan and the two dedicated
  business read replacements. S5 began only after 098/099 reviewer evidence,
  and S6 then completed the d064 runtime and Browser release gate.
- Existing Chat trace rows and Profile `provider_traces` are inert legacy
  history after cutover. They are neither backfilled nor used as a new Trace
  source.
- `ArtifactStore` has a general explicit immutable-create capability used by
  both recovery copies and deterministic snapshot generations; only the
  lock-serialized canonical pointer uses intentional overwrite. The worker also
  has capture/projector heartbeat semantics. These are deliberate runtime
  responsibilities, not implicit properties of object storage.
- Trace availability is honest: observation failures cannot take down a model
  call, but neither can they masquerade as a complete observable record.

## S0 Acceptance Evidence

- Unit tests use a deterministic clock to prove dispatch/terminal timestamps
  for every transport outcome and prove pre-capture plus pre-response redaction.
- DB tests prove same-id idempotency, different-content collision, atomic
  event/outbox/desired-epoch commit, 100-row `SKIP LOCKED` claims, lease retry,
  ordering, and workspace ownership query scope.
- Object-store integration proves the general `putIfAbsent` collision/hash
  behavior for recovery copies and deterministic `epoch-${targetEpoch}`
  generations, plus the exact MinIO canary sequence including post-delete
  absence and cleanup failure.
- Concurrent-projector integration proves same-workspace serialization,
  cross-workspace parallelism, crash before/after canonical replacement,
  deterministic generation key/checksum resume, different-checksum terminal
  collision before canonical replace, no partial JSON, and direct input/output
  in every retained snapshot event.
- Size/retention tests prove the 2 MiB failure record, 64 MiB prior-snapshot
  preservation/capacity state, 14-day expiry order, and visible accumulator.
- API/Web tests prove ownership, second-pass redaction, stale/capacity/retention
  envelopes, clean removal of old Trace reads, and the two business pages using
  their dedicated non-Trace reads.
- S5 evidence includes the accepted 098/099 provider reports plus an
  all-surface prompt inventory/parity report. S6 runs ready -> writer -> MinIO
  canary -> provider check on a d064-owned stack.

## Related Sources

- `docs/core/decisions/ADR-007-trace-console-read-only.md`
- `docs/core/techstack/07-trace-console-local-workspaces.md`
- `docs/core/architecture/security.md`
- `docs/core/testing/test_strategy.md`
- `docs/core/techstack/09-testing-quality-gates.md`
- `docs/draft/101-chat-model-observability-baseline/{GOAL.md,product-design.md}`

## Implementation Acceptance Addendum (2026-07-13)

The S1--S6 implementation and clean cutover are complete in the d064 managed
worktree. This addendum records implementation evidence; it does not change the
authority split or capacity/retention decisions above.

- The new workspace event/outbox and serialized projector are the only active
  writer truth. Immutable per-call objects remain recovery/checksum copies, and
  `${workspaceId}/trace/events.json` remains the eventual canonical read
  snapshot with complete redacted records inline.
- The legacy Chat/Profile Trace writers, readers, nested routes, and mixed UI
  were removed without backfill. Legacy `provider_traces` and Chat reference
  data are inert history, not compatibility sources.
- After independent real-provider acceptance of Chat 098 and 099, five current
  effective prompt surfaces were frozen as canonical v1 with `baseline` arm;
  non-current prompt sources were physically removed and supply/schema/policy
  behavior no longer branches on the prompt-version string.
- d064 runtime acceptance passed API/worker readiness, the explicit MinIO
  put/get/SHA/delete/absence canary, and the independent provider check. Real
  v1 Chat retrieval/final-reply and Profile extraction/merge events appeared
  together in canonical generation 52; the DB, immutable copies, and canonical
  snapshot checksums agreed.
- Independent Browser review accepted the model-only list/detail in English
  and Chinese at 1440x900 and 390x844, including successful and failed attempts,
  keyboard/collapse behavior, output-first presentation, and no horizontal
  overflow or secret-bearing UI.
