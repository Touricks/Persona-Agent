# Architecture 03: Redis, BullMQ, and Worker Runtime Standard

Status: current (audited 2026-07-06) — target standard

## 1. Purpose

Redis/BullMQ provides runtime transport, retry state, queue depth, and short-lived cache. It does not store accepted persona memory, active heads, profile truth, or purge completeness.

Postgres owns durable workflow intent through `queue_outbox` and worker observability through `worker_runs`, `workflow_tool_calls`, `profile_build_steps`, and chat/tool trace tables.

## 2. Redis role boundaries

| Role | Allowed | Forbidden |
|---|---|---|
| BullMQ producer | Publish validated queue payloads with deterministic job ids. | Store product truth. |
| BullMQ worker | Consume at-least-once jobs and call idempotent services. | Bypass DB idempotency or write partial side effects. |
| QueueEvents | Observe runtime events. | Become only audit trail. |
| Cache connection | Cache approved derived reads with TTL/invalidation. | Cache evidence/profile/head without freshness rules. |
| Dedupe/lock keys | Short-lived operational coordination. | Replace DB uniqueness for product invariants. |

## 3. Queue outbox state machine

```text
pending -> publishing -> sent
publishing -> failed_retryable -> publishing -> sent
publishing -> failed_final
```

Rules:

1. A user command is durable only after Postgres transaction commits.
2. BullMQ publication can be replayed from `queue_outbox`.
3. Duplicate BullMQ job delivery must be idempotently handled by repositories.
4. Redis outage must not lose profile build intent.
5. No in-memory queue fallback in final runtime.

## 4. Worker queue registry

| Queue | Job name | Producer | Worker | Payload contract | Idempotency key | Durable writes | Retry |
|---|---|---|---|---|---|---|---|
| `import-normalization` | `normalize_source` | API import route via outbox | Import worker | `{workspaceId, sourceDocumentId, requestedAt}` | `normalize:{sourceDocumentId}:{sourceHash}` | source speakers, canonical messages, import quality, build outbox | retry dependency errors; final schema errors |
| `profile-build` | `start_profile_build` | API/ProfileBuild service | Profile worker | `{workspaceId, profileBuildRunId}` | `profile-build:{profileBuildRunId}` | profile_build_runs/steps | retry dependency errors |
| `profile-extraction` | `extract_profile_patch` | Profile worker/tool | Extraction worker | `{workspaceId, profileBuildRunId, targetRoleId, section, chunkRef}` | `extract:{runId}:{targetRoleId}:{section}:{chunkHash}` | provider_traces, profile_build_steps | retry provider transient errors |
| `profile-merge` | `merge_profile_patch` | Profile worker | Merge worker | `{workspaceId, profileBuildRunId, targetRoleId}` | `merge:{runId}:{targetRoleId}` | ProfileMergePatch trace; no head move | retry DB/transient errors |
| `persona-version` | `save_persona_version` | Merge worker | Version worker | `{workspaceId, profileBuildRunId, targetRoleId}` | `version:{runId}:{targetRoleId}:{documentHash}` | commits, documents, profile blocks, heads, head audit | retry until transaction succeeds or final invariant error |
| `chat-response` | `generate_persona_chat_reply` | API chat route | Chat worker optional | `{workspaceId, sessionId, userMessageId}` | `chat:{sessionId}:{userMessageId}` | chat toolcalls, trace, message | retry provider transient errors; no duplicate reply |
| `chat-transcript-import` | `import_agent_chat_transcript` | Chat import action | Import worker | `{workspaceId, sessionId, sourceDocumentId}` | `chat-import:{sessionId}:{sourceDocumentId}` | source document, canonical messages if retained, profile build outbox | retry dependency errors |
| `outbox-publish` | `publish_pending_outbox` | Scheduler/API | Outbox worker | `{outboxId}` | `outbox:{outboxId}` | queue_outbox status | retry Redis dependency errors |

## 5. Worker handler rules

Every handler must:

1. Parse payload through `packages/contracts` schema.
2. Insert/update `worker_runs` at start and finish.
3. Use deterministic idempotency keys.
4. Call repositories/services, not raw SQL in handler body.
5. Classify failures as retryable dependency, retryable provider, final validation, final invariant, or cancelled.
6. Never fall back to static JSON, mock profile, or in-memory queue as final chain.
7. Redact provider keys, DB URLs, Redis URLs, raw secret headers, and raw conversation text in operator errors.

## 6. Worker persistence tables

The worker runtime depends on these Postgres tables, defined in `02-persistence-postgres.md`:

| Table | Worker use |
|---|---|
| `queue_outbox` | Durable queue publication intent and retry status. |
| `worker_runs` | Per-attempt execution log. |
| `profile_build_runs` | Top-level workflow state. |
| `profile_build_steps` | Step status and summaries. |
| `workflow_tool_calls` | Controlled profile-build toolcall audit. |
| `provider_traces` | Provider/model call audit. |
| `persona_chat_tool_calls` | Chat profile/read/status tool trace. |
| `persona_chat_traces` | Final chat trace. |

## 7. Redis key naming

General format:

```text
persona-memory:<env>:<concern>:v1:<workspace-or-resource>:<hash-or-id>
```

No unversioned global keys. No raw JSON as keys.

## 8. Redis key registry

| Key pattern | Purpose | Source of truth | TTL | Invalidation | P0 status |
|---|---|---|---|---|---|
| `persona-memory:<env>:queue:v1:<queueName>` | BullMQ queue namespace. | `queue_outbox` + worker tables | BullMQ-managed | Job retention policy | Required |
| `persona-memory:<env>:cache:v1:persona-document:<workspaceId>:<targetRoleId>:<commitId>` | Cache immutable PersonaDocument read. | `persona_documents` | 5–30 min | None required for immutable commit key; purge deletes by workspace prefix if supported | Allowed |
| `persona-memory:<env>:cache:v1:profile-block:<workspaceId>:<targetRoleId>:<commitId>:<section>:<hash>` | Cache string ProfileBlock. | `persona_profile_blocks` | 5–30 min | Rebuilt on new commit; old commit key immutable | Allowed |
| `persona-memory:<env>:cache:v1:role-registry:<workspaceId>` | Role selector/readiness. | `workspace_roles`, `speaker_role_bindings` | 30–120 sec | role/binding/class change | Allowed |
| `persona-memory:<env>:cache:v1:active-head:<workspaceId>:<targetRoleId>` | Active commit pointer. | `persona_heads` | <= 15 sec | head movement | Conditional; prefer DB read if simple |
| `persona-memory:<env>:cache:v1:trace-summary:<workspaceId>:<traceId>` | Trace Console summary. | trace tables | 30–300 sec | step append/update | Allowed |
| `persona-memory:<env>:dedupe:v1:toolcall:<idempotencyKey>` | Short operational dedupe. | DB unique constraints | <= 10 min | expire only | Optional |
| `persona-memory:<env>:lock:v1:profile-build:<profileBuildRunId>` | Bounded coordination lock. | DB status and idempotency | <= job timeout | release by token | Optional; not correctness source |
| `persona-memory:<env>:rate:v1:chat:<workspaceId>:<window>` | Future chat/proactive rate limit. | DB/settings where product-critical | per window | expire | P1 |

## 9. Cache-aside standard

A cache entry is allowed only when the owning spec defines:

1. Key format.
2. Source of truth.
3. Loader/recompute function.
4. TTL and jitter.
5. Invalidation triggers.
6. Acceptable staleness.
7. Redis outage fallback.
8. Corrupted entry behavior.
9. Workspace purge behavior.
10. Metrics.

Default: if any field is missing, do not cache.

## 10. Data consistency classes

| Data class | Policy |
|---|---|
| PersonaDocument by commit | Safe to cache by commit key. Immutable. |
| Active PersonaHead | Avoid cache or use very short TTL + invalidation. |
| Role registry | Short TTL allowed. |
| Profile block by commit | Safe to cache by commit key. |
| Chat session state | Use DB; short UI cache only. |
| Profile build run state | Use DB; Redis only as queue. |
| Evidence/observation internals | Do not cache unless trace/read model explicitly defines freshness. |
| Queue readiness/depth | Live probe or very short TTL. |

## 11. Failure modes

| Failure | Expected behavior |
|---|---|
| Redis unavailable during API command | If DB transaction/outbox succeeds, publisher retries later; else return dependency-unavailable. |
| Redis unavailable during direct enqueue | Task client returns dependency-unavailable unless outbox fallback is used. |
| Job delivered twice | Handler idempotently no-ops or returns existing result. |
| Worker crashes mid-job | `worker_runs` shows unfinished attempt; retry resumes from DB state. |
| Provider schema invalid | Final rejection for that step; no PersonaDocument write. |
| Persona version transaction fails | Head remains unchanged. |
| Cache corrupt | Delete/ignore and reload from Postgres. |
| Redis memory eviction | Product truth unaffected; alert queue/cache reliability issue. |

## 12. Readiness and shutdown

Readiness probes:

- Redis ping.
- Required queue registry loaded.
- QueueEvents connection ready.
- Outbox publisher state.
- Worker process ready.
- Postgres ping.
- Queue depth: waiting, active, delayed, failed.
- Redacted dependency status.

Shutdown order:

1. Stop accepting new jobs.
2. Close BullMQ workers.
3. Close QueueEvents.
4. Close producer queues.
5. Close Redis connections.
6. Close DB pool.

## 13. Testing gates

```bash
pnpm typecheck
pnpm test
pnpm lint
git diff --check
rg -n "new Queue|new Worker|from 'bullmq'|from \"bullmq\"" apps packages
rg -n "persona-memory:.*:cache|queue_outbox|worker_runs" apps packages
```

Release blockers:

- Business code imports BullMQ directly instead of typed task client.
- Queue payload lacks Zod contract.
- Queue job has no deterministic job id.
- Handler writes non-idempotent product rows.
- Redis key has no TTL where required.
- Cache entry has no source-of-truth declaration.
- Worker handler does not record `worker_runs`.
- Workflow write tool can be invoked by ordinary Persona Chat agent.

## 14. Worker concurrency and outbox backpressure (094)

Two cross-queue runtime knobs are env-configurable; both default to the historical behavior, so an
unset environment reproduces the shipped runtime byte-for-byte.

| Env | Process | Default | Semantics |
|---|---|---|---|
| `WORKER_QUEUE_CONCURRENCY` | worker | 1 | BullMQ per-queue worker concurrency, applied uniformly to all four registered worker queues. Non-integer / sub-1 values fail worker startup instead of silently degrading. |
| `WORKER_MAX_QUEUED_JOBS` | worker | 0 (unlimited) | Per-queue backlog cap (`waiting + delayed`) enforced by the outbox publisher. When a target queue is at or above the cap, the publisher leaves the row `pending` (durable intent is never lost — not published, dropped, or failed) instead of enqueuing it. Negative / non-integer values fail startup. |

Backpressure starvation guard: `claimPublishable` orders the global outbox FIFO by `created_at ASC`
with no per-queue fairness, so a backpressure-skipped row would otherwise be re-claimed and skipped
every poll, head-of-line blocking younger rows of other (healthy) queues indefinitely. To yield its
claim slot, a skipped row's `next_attempt_at` is pushed forward by one poll interval
(`requeuePending(id, delayMs)`, `delayMs` = `WORKER_OUTBOX_POLL_MS`); the claim's `attempt_count`
increment is undone so a backpressure skip never counts as a real publish attempt (`delayMs = 0`
keeps the legacy immediate-re-claim behavior). Source: `apps/worker/src/outbox-publisher.ts`,
`outbox-repository.ts`, `dev-worker.ts`.
