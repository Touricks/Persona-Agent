# Decisions

Status: Accepted synthesis
Owner: Architecture maintainers
Last Updated: 2026-07-12
Applies To: PersonaMemory v10 architecture decisions
Depends On: ADR source files in this directory (`ADR-001` ~ `ADR-022`)
Blocks: Product or architecture changes that conflict with accepted ADRs
Decision State: Accepted

自 2026-07-06 文档重整起，全部 ADR 原文（含 Addendum）就在本目录；本 README 是索引。带 Addendum 的 ADR 必读附录——附录是最新裁决。

## 1. Accepted Decisions

| ADR | Decision | Addendum |
|---|---|---|
| ADR-001 | Persona Agent is the product frame; profile report is only a memory surface. | — |
| ADR-002 | Workspace roles use `target`, `context`, and `other` profile participation classes. | — |
| ADR-003 | Long-term memory updates come from conversation sources, not arbitrary manual patches. | **2026-07-05**: chat sessions may be explicitly precipitated as conversation sources under an identity-eligibility matrix (self-mode only, user-side evidence only, persona five-domain data untouched, roleplay sessions rejected at the data layer); past-chat recall is served by session episodic records via history tools, not persona memory. |
| ADR-004 | PersonaDocument is the commit-pinned profile snapshot. | — |
| ADR-005 | Reply status is a required toolcall before final chat response. See also ADR-008 (hard boundary preserved) and ADR-017 (`assess_persona_reply_status` in tool surface v2). | — |
| ADR-006 | DeepAgent is orchestrator only, not product truth. See also ADR-008/011 ("DeepAgent" is the product noun; runtime is LangChain `createReactAgent`, not the `deepagents` npm package). | — |
| ADR-007 | Trace Console is read-only. | — |
| ADR-008 | Persona Chat toolcall runtime adopts LangChain standard components (supersedes calibration slice D1, now archived at `docs/archive/core-slices/`). | — |
| ADR-009 | Persona Chat LangChain runtime uses a custom Ark Responses chat model adapter; stock `ChatOpenAI.withStructuredOutput` is not production-safe for the current endpoint. | — |
| ADR-010 | LangGraph checkpointer is trace-only implementation detail, never product truth; `PostgresSaver` and LangSmith tracing are forbidden. | — |
| ADR-011 | `deepagents` npm package is rejected for Persona Chat production harness; use `createReactAgent`/`createAgent` instead. | — |
| ADR-012 | Profile Build extraction adopts an agentic runtime isomorphic to Persona Chat (`PROFILE_BUILD_RUNTIME=fixed|langchain`; shared-prefix prompt for provider cache). | — |
| ADR-013 | Deterministic verification enters the extraction loop as a dry-run tool; the model never adjudicates verification results. | — |
| ADR-014 | Merge stays structured (not agent-ized); memory rhythm uses four deterministic tiers with hard clamping. | — |
| ADR-015 | No model-authored numeric persona dimensions; intensity tiers are derived render-side. | — |
| ADR-016 | B5 agentic-extraction kill criterion verdict: default switch rejected; `fixed` remains the default build runtime. | — |
| ADR-017 | Persona Chat tool surface v2 (7 tools; role_profile/dialogue_style move to deterministic system-prompt injection); `fixed-plan-parity` assertions unfrozen in three scoped items and re-frozen on the new plan. | — |
| ADR-018 | Memory RAG infrastructure uses Qdrant (docker) + embedding service. | **2026-07-05 晚**: embedding switched to the Byte Ark embedding endpoint (`EMBEDDING_*` env); the "local embedding model via host sidecar" half is revoked. Vectors never enter document hash. |
| ADR-019 | Growth-style memory domains adopt object→content Map layout per Agentopia memory files; decision_action migrates to flat-append records (PersonaDocument v12). | **Addendum A** (source-calibrated three-domain shapes; A3: decision migration executes inside chat E2, not a separate personaBuild plan) + **Addendum B** (second-round Agentopia borrowing verdicts, incl. B4 session precipitation alignment with ADR-003 Addendum). |
| ADR-020 | Transfer moves persona memory as head-snapshot-only JSON: full id remap on import, auto-created context counterparts, provenance-based context→target promotion (`memory_import` trigger), strict `personaSchemaVersion` rejection. profileClass immutability is relaxed for this one direction only. | **2026-07-07**: implementation-layer verdicts Q1–Q10 (stateless two-phase import, 20MB JSON body, origin dedicated columns, manifest-hash-before-remap ordering, Transfer-only `persona-embedding` outbox chain, user_self demotion on person import, repo-level `upgradeRoleClassToTarget`, counterpart decision contract, pure-JSON export) + fact correction: embedding is NOT on the outbox today (inline in profile-merge worker); the outbox embedding link is new. Design doc: `architecture/modules/transfer/transfer-backend-design.md`. |
| ADR-021 | Chat message truth is one contract-message row with two pure provider/LangChain projections; trace visibility is orthogonal to sender vocabulary. | — |
| ADR-022 | Workspace model-call observability uses Postgres event/outbox write truth, immutable recovery copies, and serialized eventual MinIO `events.json` snapshots; Trace is a model-only clean cutover. | **2026-07-12**: locks 2 MiB event, 64 MiB snapshot, 14-day retention, no automatic partition, ownership/redaction, v1 gating, and liveness/readiness/canary split. |

## 2. UI Migration Decisions

- `Profile Build` and `Profile Preview` are separate modules.
- `Profile Preview` is the user-facing five-domain dashboard.
- `Trace` is the read-only workspace model-interaction observatory defined by ADR-022, not a repair, workflow-audit, or write surface.
- `other` never appears as a Role Registry person or profile participant.
- Chat transcript import is explicit and confirmation-gated.

## 3. Post-Migration Decisions (2026-07-02)

Recorded here without dedicated ADR files; promote to an ADR file in this
directory if any of them becomes contested.

- Workspace display names are limited to 1-15 trimmed characters, enforced at
  contracts, API, and input layers; legacy over-long names were truncated by
  data migration `0003_workspace_display_name_limit.sql`.
- Long lists collapse to the newest entry with a draggable, viewport-bounded
  Expand dialog (`ExpandableListSection` + `DraggableDialog`). Actionable work
  queues (Roles pending sources) never collapse. Dragging is hand-rolled
  pointer events; react-draggable was rejected because it depends on
  `findDOMNode`, removed in React 19.
- Persona Chat reply completion/failure is surfaced by 2-second polling of the
  response-status read model, resuming after reload via `derivePendingPoll`.
  Server-sent events remain an optional P1 optimization.
- Worker job exhaustion propagates to durable failure states: final-classified
  errors are wrapped in `WorkerUnrecoverableError` (fail on first attempt), and
  an `onJobExhausted` callback marks profile-build runs `failed` and chat
  outbox rows `failed_final` with short redacted failure codes only.
- UI copy renders the `PersonaDocument` entity as "Persona profile" / "profile
  version"; the entity name is unchanged in contracts and persistence.
- Web UI adopts a cross-cutting bilingual layer via `i18next` + `react-i18next`
  (English default, Chinese as the second locale); `next-intl` and `/[locale]`
  route segments are rejected (all pages are thin server wrappers over client
  components, so RSC translation and locale routing add cost without benefit).
  Language is stored in cookie `pm_lang`; `layout.tsx` (server) reads it to set
  `<html lang>` and synchronously initializes i18next, guaranteeing a
  zero-mismatch first paint. All UI chrome copy goes through `t()`, organized by
  module namespace, with resources inlined at build time. "Full separation" is
  enforced by six acceptance gates — including a ratcheting `react/jsx-no-literals`
  gate (English side), an `rg` CJK scan excluding `locales/` (Chinese side), an
  en/zh key-parity test, and a `{workbench,landing}×{en,zh}` hydration matrix.
  Dates/numbers stay `en-US` (v1 does not localize them). Module carrier doc:
  `architecture/modules/i18n/prd.md`.
- Fixed-viewport containment (2026-07-07): the document scroll layer is welded
  shut in `globals.css`, so long routes import overflow into `PageScrollShell`
  (fixed header) plus inner `ScrollFillPane` panes rather than letting the whole
  `<main>` scroll — `PageScrollShell` is preferred over full-page `<main>`
  scroll because it keeps the primary action pinned and avoids the bare
  `position: sticky` tall-column reachability trap. `LandingAuthFacadePage` is
  the sole exception (no shell): it is its own scroll container
  (`height: 100vh` + `@supports (height: 100dvh)` override + `overflowY: auto`).
  The acceptance contract is per-viewport (desktop no-scroll + anchors above
  fold; 320px reflow no-horizontal-scroll + critical components reachable),
  enforced by `apps/web/scripts/check-viewport-fit.ts`. Follow-up (separate
  task): make `PERSONA_CHECK_MAIN_SCROLL=1` the CI default after a full-route
  audit. See `architecture/frontend_v1.md` §2.3/§6.

## 4. Decision Change Rule

When changing any accepted decision, update both:

1. the source ADR file in this directory;
2. the synthesis docs under `docs/core/architecture/` that cite it.
