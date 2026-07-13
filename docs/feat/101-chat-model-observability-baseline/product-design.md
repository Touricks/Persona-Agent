# 101 — Workspace model-call observability baseline

Status: accepted and implemented; S0--S6 and final Browser acceptance complete

Owner: product-design

Last updated: 2026-07-13

Applies to: all model/provider calls made on behalf of one workspace

Depends on: `docs/core/decisions/ADR-007-trace-console-read-only.md`; `docs/core/techstack/07-trace-console-local-workspaces.md`; current Trace UI and contracts

## 1. Current objective and product boundary

Trace is the workspace's **model-interaction observatory**. Its primary job is to let an authorized operator inspect what a model was given, what it returned, and when/how the call ran—so prompt iteration can be evaluated against real model behavior.

The primary information hierarchy is fixed:

```text
workspace
  -> model-call timeline (all workspace model calls, ordered by request start time)
    -> one model call (input, output, and compact execution metadata)
```

The baseline covers every provider/model call in a workspace, including but not limited to chat retrieval rounds, final replies, Profile Build extraction/merge calls, and any future registered model surface. A Chat-only call ledger is insufficient.

### Locked product decisions

1. **Trace is read-only.** It remains a persisted, authenticated inspection surface under ADR-007; it does not retry, replay, edit prompts, mutate jobs, or create product data.
2. **One event means one provider request/response attempt.** Retries are separate events, never a counter hidden in one card. A failed call is still a first-class timeline event.
3. **Start time is the primary time coordinate.** The timeline sorts descending by `startedAt`, and the human-facing main timestamp is request start time—not row insertion time nor completion time. Duration is adjacent compact metadata.
4. **The Trace home screen contains model interactions only.** Import, binding, candidate verification, Profile Build workflow state, merge/version/head state, chat business state, queue/worker state, and generic audit issues must not occupy its metrics, filters, cards, or detail pane.
5. **Business/operations audit is not deleted as product evidence, but is out of this task's UI.** If it remains user-visible, it must be moved by a separately specified feature to a distinct Workspace Operations/Audit route (recommended future route: `/workspaces/:workspaceId/operations`). It must have no card, filter, counter, or default link in the new Trace model-interaction flow.
6. **Technical persistence target and clean cutover:** the workspace event log is MinIO `workspaceId/trace/events.json`. Every retained event itself must contain the complete, server-redacted logical model-call record: timing/status/usage/parameters plus the Input and Output records defined below. A metadata-only event plus a payload reference is not a valid product record. A per-call immutable object may exist only as a technical recovery/checksum copy; it cannot replace the complete `events.json` event for product reads. New Trace reads only this schema and does not backfill or fall back to current DB references, per-call artifacts, or separate provider-trace records. The tech-designer owns append/replace consistency, concurrency, indexing, clean-cutover writer replacement, and retention mechanics.
7. **Sensitive-data access is settled.** This is a self-use product: the existing authenticated workspace-ownership check is sufficient to read effective input/output. No additional owner/debug capability is required. Before capture and again before any response is returned, the server must remove API keys, `Authorization`/`Cookie` headers, provider credentials, connection strings, and environment secrets. Prompt/persona/user input/model output remain viewable to the authenticated workspace owner as sensitive debugging data.

## 2. Target user journey

1. An authorized workspace owner opens `/workspaces/:workspaceId/trace` after a model-backed flow runs.
2. They see a chronological model-call timeline. Each row answers at a glance: **when did the request begin, which model/surface ran, did it succeed, how long did it take, and how many tokens did it use?**
3. They select a call and enter `/workspaces/:workspaceId/trace/model-calls/:modelCallId`.
4. The detail view shows the exact captured input boundary (instructions + structured messages/input + tool declarations) and the model output boundary (text/structured output + emitted tool calls + provider result), alongside concise execution metadata.
5. During prompt iteration, the operator compares distinct calls by opening them from the timeline; Trace itself does not alter a prompt or send another model request.

The initial scope does not need a prompt editor, diff engine, replay button, bulk export, or user-configured dashboard. Those would blur observation into control and require their own product/security decision.

## 3. Prompt baseline cutover and experiment identity

The current effective prompt is reset to the canonical **v1 baseline** so later behavior comparisons start from an unambiguous origin.

- This cutover is independent from, and strictly follows, accepted 098 and 099 real-provider completion evidence. Their package checks alone do not authorize the cutover.
- For every registered provider prompt surface, retain the effective content at cutover and re-identify that exact effective content as canonical `v1`. This is a lineage reset, not a prompt semantic change, tool-surface change, or model-parameter change.
- Later prompt experiments must start at `v2` (or a later immutable version) and identify a named immutable `experimentArm`; `baseline` is the required arm value when no experiment assignment applies.
- Every model-call event must persist and display `promptTemplateId`, `promptVersion`, `contentHash`, and `experimentArm`. The timeline may show compact version/arm chips; the detail header/metadata exposes the full identifiers and content hash. This is the minimum evidence needed to compare behavior without inferring a prompt version from timestamp or source code.
- 101 records and displays experiment identity but does **not** implement A/B assignment, traffic allocation, experiment creation, an experiment-management UI, or prompt export.

## 4. Model-call event and display semantics

### Required event facts

Every stored workspace model-call event must make the following facts available to the timeline/detail read model:

| Group | Required facts | Presentation rule |
| --- | --- | --- |
| Identity | stable `modelCallId`, workspace scope, provider/model identifier, registered model surface/kind, `promptTemplateId`, `promptVersion`, `contentHash`, `experimentArm`, and policy identity when present | No raw workspace/session/user ids in timeline labels. Timeline shows compact version/arm chips; full template id/hash remain in authorized detail metadata. |
| Timing/status | `startedAt`, `durationMs`, terminal status (`succeeded`/`failed`), provider/HTTP status when returned | `startedAt` is prominent; duration/status are compact chips. Completion timestamp may appear in expanded metadata, never replaces start time. |
| Usage/parameters | input/output/reasoning/total token usage when reported; reasoning effort, thinking mode/type, max-output or equivalent model parameters when actually sent | Absence is rendered as “not reported”, never zero. Do not invent provider-normalized values. |
| Input | system/instructions, structured `input` or messages, tool declarations/schema, model request parameters | Shown only in selected-call detail; it is not summarized into timeline copy. |
| Output | textual or structured model output, tool calls emitted by the model, provider status/response id, usage, and redacted failure record | Shown only in selected-call detail. A tool declaration belongs to input; a tool call emitted by the model belongs to output. |
| Capture integrity | complete-record checksum/version plus an explicit `captureFailure` when the observability record itself could not be retained | New retained events are never metadata-only and never silently truncated. A capture failure is a visible failed observability event, not a successful call with a missing payload. |

The `events.json` record must represent the same logical unit. It may have a compact timeline projection and a full detail projection, but both are projections of the event's own complete redacted input/output record. The detail view cannot dereference a payload object, join arbitrary business tables, or reconstruct/rewrite the event after the fact.

### Retention and size-limit visibility

No retention, response-size, or timeline-window limit may silently erase, truncate, or make a complete event look complete.

- A retained event contains its full redacted logical input/output record in `events.json`; a side-object pointer is not a retention substitute.
- If an event would exceed an approved storage-size limit, the system records an explicit `capture_size_limit_exceeded` observability failure with start time, model/surface, measured size, limit, and a statement that no complete input/output record was retained. The timeline/detail must render this as failed/incomplete. It must not present a clipped request/response as successful evidence.
- A size threshold is not permission to silently window long prompts, tool schemas, messages, or outputs. Continuing to retain such calls requires a separately approved shard/partition design that preserves the product rule: the event remains a complete logical record, not metadata plus an opaque payload reference.
- If an approved retention policy expires an older event, the timeline must visibly state the unavailable time range/count and the retention reason. A missing older segment cannot be mistaken for an empty workspace or an unbounded history.

### Input boundary

The Input panel is structured into three collapsible, independently labeled sections:

1. **Instructions / system prompt** — the actual captured `instructions`/system text sent for this call.
2. **Messages / structured input** — request `input`, including ordered role/content items or an equivalent structured request body.
3. **Tools and runtime parameters** — provider tool declarations/schema plus model/reasoning/thinking/output-limit parameters sent with the request.

This is intentionally the effective request, not merely a registry template. It permits observing prompt assembly and model behavior together.

### Output boundary

The Output panel is structured into four sections:

1. **Model response** — model text, or the returned structured output if no text is emitted.
2. **Model-emitted tool calls** — tool name plus structured arguments/identifier as returned by the model. Tool execution results are not model output and belong outside this baseline unless a later model-call event records them as input to a subsequent request.
3. **Provider result** — provider status, response id, HTTP status, and sanitized error details for failures.
4. **Usage** — provider-reported token breakdown; it duplicates compact card metadata only to make detailed inspection self-contained.

For a failure, preserve the captured input when available; show a failure state and sanitized provider error rather than an invented response. For a call with no output text but valid tool calls, show the tool calls as the primary output rather than an “empty reply” error.

### Sensitive-data boundary

Effective prompts, persona supply, user messages, retrieved memory, and model output are **sensitive debugging data**, even when they are necessary to inspect model behavior. The authenticated workspace owner may view them; no extra owner/debug capability is required. The detail screen must carry a persistent, bilingual “sensitive model data” notice before the input/output panes.

The following must never be captured for display: API keys, `Authorization`/`Cookie` headers, provider credentials, unredacted connection strings, or arbitrary process/environment values. Server-side secret redaction happens before capture and again before the MinIO event is returned. Browser-side hiding is not a security boundary.

The baseline has no download or bulk-copy control. Individual section copy may be proposed only in a later security-reviewed slice; it is not required to make model behavior observable. Collapse/expand controls are required to make long prompt/messages/tool schemas legible without silently omitting them.

## 5. Trace information architecture and routes

### Canonical routes

| Route | Purpose |
| --- | --- |
| `/workspaces/:workspaceId/trace` | Workspace model-call timeline; this is the only Trace landing page. |
| `/workspaces/:workspaceId/trace/model-calls/:modelCallId` | One model-call input/output/detail inspection page. |

This is a clean cutover: remove the old chat/profile-build-nested Trace routes, UI readers, API readers, and writer paths rather than redirecting, backfilling, or retaining them as compatibility entry points. New Trace displays only new-schema `events.json` events.

### Timeline

- Default sort: `startedAt` descending; pagination/windowing is allowed but must preserve the total order and expose that older calls are not loaded yet.
- Default filters: time range, status, model identifier, and model surface/kind. These are model-call facts only.
- Each row shows: start timestamp, model identifier, surface/kind, prompt version/experiment arm, status, duration, and token total (or “not reported”). Prompt text, user text, persona names, business-run progress, and raw output do not appear in the row.
- Selecting a row opens the canonical detail route. Selected state must be URL-addressable; it cannot exist only in a transient side drawer.
- The existing broad Trace metrics/categories (imports, profile builds, versions, chat sessions, queue/worker, warnings) are removed from this page.

### Detail page

- Header: back to model calls, start timestamp, model/surface, prompt template/version/content hash/experiment arm, status, duration, token summary, and model reasoning parameters. This is the entire above-the-fold summary.
- Main body: sensitive-data notice, Input panel, Output panel, and a compact capture-integrity/provider-meta strip.
- Long content uses bounded internal scroll panes with expand/collapse controls. The page does not introduce a right-hand business/audit sidebar.
- A model call may carry a small contextual origin label (for example “Persona Chat retrieval loop” or “Profile Build extraction”) solely to help identify the model surface. It must not expand into chat reply status, source-import summaries, queue state, or other business workflow cards.

## 6. Visual specification and reviewer inputs

Original visual intent: preserve the existing PersonaMemory Observatory language—dark navy/star-field shell, compact chips, restrained cyan/purple emphasis, rounded low-contrast panels—while replacing the current mixed business-event dashboard with a focused technical timeline. Adjacent visual source: `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html` Trace screen and current `apps/web/src/trace/ProviderModelCallsSection.tsx` pane/chip treatment.

### Target viewport and layout

- Primary route: `/workspaces/:workspaceId/trace` at **1440 × 900**.
- Detail route: `/workspaces/:workspaceId/trace/model-calls/:modelCallId` at **1440 × 900**.
- Mobile checks: both routes at **390 × 844**.
- Desktop timeline: after the application sidebar, use a single primary content column; no category rail and no business-detail rail. The scrollable timeline owns the available content height below a compact header/filter row.
- Desktop detail: Input and Output use two equal columns when their container is at least 960 px wide. Each content pane has a 480–560 px bounded internal scroll region; metadata remains above it. Below 960 px, panels stack Input then Output.
- Timeline cards: 56 px minimum interactive row height, 8–12 px vertical rhythm, full-card keyboard target, and no horizontal clipping. Timestamp is the first textual fact; status and compact metadata wrap rather than compress into unreadable ellipses.
- Mobile: one column; header/filter chips horizontally wrap; Input then Output stack; no horizontal page scrolling; bounded code/text panes may scroll only internally.

### Required interaction and state matrix

| State/interaction | Required behavior |
| --- | --- |
| Timeline loading | Skeleton rows that retain time/model/status/duration silhouette; no stale business cards. |
| Empty workspace | “No model calls recorded” plus a concise explanation that a model-backed workspace action will appear here; no import/build/queue empty-state CTA. |
| Select timeline row | Navigate to the canonical detail URL; selected/focused item is obvious and keyboard operable. |
| Expand/collapse input or output section | Toggle only that pane; `aria-expanded` and focus order remain correct. |
| Succeeded | Success state plus captured input/output and reported metadata. |
| Failed | Error state, start time/duration, available input, provider status, and sanitized error; no fake output. |
| Capture-size/retention failure | Failed/incomplete state with the exact reason, measured limit facts when applicable, and no invented or clipped input/output. A complete event is never reduced to metadata plus a payload reference. |
| Retention gap | Timeline visibly identifies the unavailable older range/count and policy reason; it does not resemble an empty or fully loaded history. |
| Unauthorized / cross-workspace / missing id | Existing typed Trace unavailable/error presentation; no data-bearing DOM or partial model content. |
| Network/API error | Typed unavailable state with retry only when safe; do not fabricate an event from client cache. |

### Prohibited patterns

- no imports, Profile Build states, candidate/merge/version cards, chat-status proof, queue/worker cards, or generic issues in the Trace main timeline;
- no modal-only event selection that loses a durable URL for a call;
- no editable prompt, replay/retry button, mutation control, manual DTO form, or test-route behavior;
- no raw secret/header/config rendering, no reliance on CSS-only redaction, and no silent truncation;
- no user-visible inline English literals in `apps/web/**/*.tsx`: all new copy uses `t()` with matching `en` and `zh` values in the `trace` namespace.

## 7. Acceptance checklist

### Product and data acceptance

- [x] A workspace with model calls from at least two product paths (one Chat path and one non-Chat model path) shows every generated call in one chronological workspace timeline.
- [x] Every displayed event has a stable id, model/surface identity, `startedAt`, terminal status, duration, and capture-integrity state; provider-reported usage/parameters appear when available and are “not reported” when absent.
- [x] 098 and 099 have independent accepted real-provider evidence before the v1 baseline cutover. Each current effective provider prompt retains byte-equivalent effective content while being re-identified as canonical v1; later experiment versions begin at v2 with an explicit immutable arm identity.
- [x] Each model-call event/timeline/detail exposes `promptTemplateId`, `promptVersion`, `contentHash`, and `experimentArm` (`baseline` when unassigned), so behavior comparisons do not depend on source-code or timestamp inference.
- [x] The active source-of-truth target is `workspaceId/trace/events.json`; tech evidence proves each retained visible timeline/detail record comes from one event that itself contains the complete server-redacted input/output logical record, rather than metadata plus a payload reference or a reconstructed mix of business audit rows.
- [x] A selected call displays its captured instructions, structured input/messages, tools/runtime parameters, model output/tool calls, usage/provider result, and sanitised failure result according to the defined boundaries.
- [x] Tests prove credentials and secrets are redacted before the event becomes readable; tests also cover sensitive prompt/persona/user text as authorized debug data, not as public summary text.
- [x] Authenticated workspace ownership permits the effective input/output detail; unauthenticated and cross-workspace callers receive typed denial with no model content. No additional owner/debug capability gate is introduced.
- [x] A successful tool-calling response renders tool calls as output even without text; a failed response never renders fabricated output.
- [x] Tests prove no new retained event silently truncates/window-crops input or output. Any capture-size failure is visible as failed/incomplete with its limit facts; any retention expiry produces a visible timeline gap/reason. A per-call immutable object is verified as recovery/checksum-only and cannot substitute for the `events.json` record.
- [x] The Trace landing page contains no old import/build/queue/version/chat-business/audit cards or filters. If an operational-audit replacement is needed, it is separately routed and specified.
- [x] Clean-cutover evidence proves the old nested Trace routes, UI/API readers, and writer paths are removed; the new Trace has no backfill, fallback reader, or compatibility projection from old DB/artifact/provider-trace sources.
- [x] A consumer scan decides whether old tables/artifacts can be physically dropped. Until then they are not a new Trace data source and their continued physical presence is not compatibility behavior.

### UI and Browser reviewer gate

- [x] Validate the two canonical routes in the correct branch/worktree-serving local stack, signed in with the project test account.
- [x] At 1440 × 900, verify timeline order by start timestamp, compact metadata readability, detail Input/Output two-column layout, internal scroll containment, collapse behavior, keyboard focus, and no business audit panel.
- [x] At 390 × 844, verify stacked panes, wrapped filter/metadata chips, visible state messaging, and no horizontal page overflow.
- [x] Independently exercise loading, empty, succeeded, failed, capture-size failure, retention gap, and unauthorized/missing-id states using persisted fixtures or controlled test data; controlled unit/contract fixtures cover non-realizable capacity and retention states, while persisted real-provider calls cover the succeeded/failed runtime paths.
- [x] Verify all new/changed visible strings exist in both `apps/web/src/i18n/locales/en/trace.json` and `apps/web/src/i18n/locales/zh/trace.json` and are rendered through `t()`.

## 8. Relationship to Chat 098/099 and superseded work

Chat 098 and 099 remain independent functional tasks and each has accepted real-provider completion evidence. That evidence was the prerequisite for the completed prompt v1 baseline cutover, but was not by itself acceptance evidence for this workspace-wide observability baseline. Conversely, 101 did not redesign or repair their prompt/loop behavior during the cutover.

This document supersedes, for 101 only, the prior prompt TXT/JSONL export proposal. Prompt export remains out of scope; the v1 baseline cutover and event-level experiment identity are current requirements.

## 9. Resolved tech-design decisions

1. ADR-022 fixes the DB/outbox authority, immutable recovery copy, advisory-lock serialized generation/canonical protocol, checksums, 2 MiB event limit, 64 MiB snapshot limit, and 14-day retention semantics. No shard design is part of 101.
2. The normalized cross-surface schema and clean-cutover writer cover every registered model surface with canonical v1 prompt identity. The consumer scan governs later physical deletion of inert legacy tables/artifacts; they are never read, backfilled, or projected by the new Trace.
3. `startedAt` is captured immediately before each actual provider dispatch and every terminal path records `completedAt`; database insertion time is never substituted.
4. Operations/Audit remains a separately authorized future information architecture if product teams require workflow inspection; it is not a fallback or compatibility surface for Trace.
