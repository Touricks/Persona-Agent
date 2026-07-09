# Persona Chat DeepAgent Calibration Slice

Status: Proposed plan
Owner: Agent/runtime maintainers
Last Updated: 2026-07-02
Applies To: Persona Chat runtime, deepagent-runtime, provider-surface, contracts, db read repository, worker provider, chat trace
Depends On: `docs/persona_memory_v10/architecture/techstack/04-deepagent-toolcall-runtime.md`, `docs/core/architecture/agent_v1.md`, ADR-003, ADR-005, ADR-006
Blocks: Persona Chat "on-demand toolcall runtime" completion claims
Decision State: Proposed

## 1. Goal

Calibrate Persona Chat to the Architecture 04 target standard plus one product
addition:

1. Persona Chat runs as a DeepAgent/toolcall runtime where the model selects
   and calls profile read tools **on demand**, instead of receiving a fixed
   pre-assembled context.
2. All five PersonaDocument domains are reachable as tools: `role_profile`,
   `dialogue_style`, `decision_action`, `relationship_memory`, `topic_memory`.
3. **Chat history is wrapped as a read tool** so the runtime can retrieve prior
   session turns on demand. This extends the Architecture 04 P0 tool list and
   must be documented there and in a new ADR.
4. Reply status remains a prior policy toolcall (ADR-005) and ordinary chat
   still never writes long-term memory (ADR-003/ADR-006).

## 2. Current Implementation Audit (2026-07-02)

### 2.1 Compliant today

| Requirement | Evidence |
|---|---|
| Four profile read tool surfaces registered, read-only, persona_chat caller | `packages/provider-surface/src/index.ts:552-595`, `packages/deepagent-runtime/src/index.ts:352-387` |
| Tool outputs are string ProfileBlocks, not raw DTOs | `packages/db/src/persona-chat-read-repository.ts` (formatted `[ProfileBlock]` text) |
| `get_relationship_profile_block` implemented at DB layer | `packages/db/src/persona-chat-read-repository.ts:209-229` |
| Reply status locked by prior toolcall; final schema excludes `replyStatus` | `packages/deepagent-runtime/src/index.ts:404-434`, `packages/contracts/src/chat.ts:91-94` |
| Status-before-final enforced; model-authored status rejected | `buildPersonaReplyGenerateInput` throws without status tool result |
| Toolcalls + trace persisted per reply; duplicate delivery idempotent | orchestrator persistence bundle; `already_completed` path |
| Ordinary chat has no workflow write tools; import goes through workflow | surface registry `allowedCallers`, `agent_chat.import.v1` |
| Durable outbox -> BullMQ `chat-response` -> worker orchestrator | `apps/api/src/routes/persona-chat.ts`, `apps/worker/src/dev-worker.ts:42-77` |

### 2.2 Gaps against the target

| # | Gap | Detail |
|---|---|---|
| G1 | Retrieval is a fixed deterministic plan, not on-demand toolcalls | Orchestrator always fetches the three role sections and a keyword-guessed topic; the model never selects tools. The LLM is called exactly once, for the final reply. `packages/deepagent-runtime/src/index.ts:256-348` |
| G2 | `relationship_memory` never retrieved at runtime | Tool is registered and DB-implemented but the retrieval plan never calls it; no counterpart resolution exists. Five domains collapse to three plus occasional topic. |
| G3 | No chat-history tool and no history in the reply input | `personaReplyGenerateInputSchema` = `lockedReplyStatus + profileBlocks + userMessage` only (`packages/contracts/src/chat.ts:85-89`). Every reply is generated from a single user message; multi-turn context is lost. |
| G4 | Topic search and topic hint are low quality and English-only | SQL `ILIKE` substring with `LIMIT 1`; `inferTopicHint` uses a hardcoded English keyword list, so Chinese messages never trigger topic retrieval. `packages/deepagent-runtime/src/index.ts:572-581`, `packages/db/src/persona-chat-read-repository.ts:232-257` |
| G5 | Ambiguity detection is hardcoded English regex | `detectAmbiguitySignals` matches "which target" etc.; Chinese ambiguity is invisible, so `needs_clarification` rarely fires. `packages/deepagent-runtime/src/index.ts:584-598` |
| G6 | No `RoleResolverAgent` behavior | Architecture 04 §3 expects mentioned roles/counterparts to be resolved from the role registry; runtime only uses `session.targetRoleId`. |
| G7 | No LangChain Deep Agents harness | `@persona-memory/deepagent-runtime` is a bespoke class; no `deepagents`/`langchain`/`langgraph` dependency exists. Architecture 04 §2 names LangChain as the harness; ADR-006 only requires orchestrator-not-truth. Decision needed (see §4 D1). |

## 3. Target Runtime Shape

```text
user message
-> chat-response queue -> PersonaChatOrchestrator
-> provider toolcall loop (bounded rounds, read-only tool allowlist):
     list_workspace_roles
     get_role_profile_block(section in five-domain sections)
     get_relationship_profile_block(counterpart resolved from registry)
     search_topic_profile_block(model-authored topicHint)
     get_chat_history_block(window/pagination)        <- new tool
-> assess_persona_reply_status (policy-owned decision, model supplies signals)
-> persona.reply.generate.v2 (locked status + retrieved blocks + history blocks)
-> validated final output -> persisted message + tool calls + chat trace
```

Invariants kept: every toolcall is registry-validated and Zod-parsed; status is
locked before final generation; final schema stays status-free; ordinary chat
performs no DB writes beyond trace; Postgres remains product truth.

## 4. Open Decisions

| # | Decision | Recommendation |
|---|---|---|
| D1 | Adopt LangChain Deep Agents/LangGraph vs extend the bespoke orchestrator into a provider-driven toolcall loop | **Superseded by ADR-008 (2026-07-02): adopt LangChain standard components.** The original "extend bespoke" recommendation is overturned; Slices A–E functional targets are absorbed by the five-phase plan in `docs/persona_memory_v10/architecture/chat-module/techstack/langchain-deepagent-migration-plan.md` (§7 mapping table). |
| D2 | History delivery: pure tool vs hybrid | Hybrid. Inject a bounded recent window (e.g. last 10 turns) into the reply input for baseline coherence, and expose `get_chat_history_block` for older/on-demand retrieval. Pure-tool-only makes every multi-turn reply spend a toolcall round for context it almost always needs. |
| D3 | Provider tool-use capability | The configured `TEXT_*` endpoint must support function calling. Preflight before Slice C; if unsupported, fall back to a structured "retrieval plan" JSON step (model outputs which tools to call, orchestrator executes) which preserves on-demand semantics without native tool use. |

## 5. Implementation Slices

### Slice A — Docs and ADR calibration

- Extend Architecture 04: add `get_chat_history_block` to the P0 read tools;
  state that ordinary chat may read session history but never writes memory.
- New ADR-008: chat history as a read tool (scope: current session only,
  string `[ChatHistoryBlock]` output, no cross-session reads in P0).
- Update `docs/core/architecture/agent_v1.md` Current Reality/Target State and
  record D1-D3 outcomes in `docs/core/decisions/`.
- Acceptance: docs merged; decision states recorded.

### Slice B — Contracts, surface registry, and DB reader for history

- `packages/contracts`: `getChatHistoryBlockInputSchema`
  (`workspaceId`, `sessionId`, `beforeMessageId?`, `limit<=50`),
  `chatHistoryBlockOutputSchema` (string block); extend
  `personaReplyGenerateInputSchema` v2 with `historyBlocks: string[]`
  (bounded) while keeping the strict status-free final output.
- `packages/provider-surface`: register `chat.read.history.v1`
  (`runtime: read_tool`, `dbWritePermission: none`,
  `allowedCallers: ["persona_chat"]`); bump reply prompt to
  `prompt.persona.reply.generate.v2` covering history usage rules.
- `packages/db`: `PersonaChatReadRepository.getChatHistoryBlock` reading
  `persona_chat_messages` (excludes the triggering user message, newest-first
  window, deterministic formatting, typed errors).
- `packages/deepagent-runtime`: bind the new tool alongside the profile tools.
- Acceptance: registry test one-entry-per-tool passes; tool output is a string
  block; unit tests for window/pagination/exclusion; `pnpm typecheck/test/lint`.

### Slice C — On-demand toolcall loop (core calibration)

- Extend the worker Responses provider with function-calling support and a
  bounded loop (max rounds, max toolcalls, per-tool input Zod parse, read-only
  allowlist: five profile tools + history tool).
- Rework `PersonaChatOrchestrator.generateReply` to run the loop: model
  requests tools on demand; orchestrator executes via registered bindings,
  records every call for trace, then requires `assess_persona_reply_status`
  before assembling `persona.reply.generate.v2` input.
- Counterpart/role resolution (closes G2/G6): `list_workspace_roles` output is
  available to the loop so the model can resolve counterparts and call
  `get_relationship_profile_block`.
- Model supplies `ambiguitySignals`/`missingProfileSignals`/`topicHint` as
  structured loop outputs; the status **decision stays policy-owned code**
  (ADR-005 unchanged). Hardcoded English keyword/regex helpers become fallback
  only (or are deleted) — closes G4-hint/G5.
- Deterministic fallback: on provider tool-use failure, degrade to the current
  fixed plan so chat availability does not regress.
- Acceptance: Architecture 04 §11 gates all pass; new gates — loop cannot call
  write tools; final generation impossible without status toolcall; every loop
  toolcall traced; Chinese-language fixtures for clarification and
  insufficient-profile branches; relationship block retrieved in a
  counterpart fixture.

### Slice D — Topic retrieval quality

- Improve `searchTopicProfileBlock`: normalized `topic_key` match plus top-N
  candidates (return up to 3 blocks) instead of `LIMIT 1`; hint now
  model-authored so Chinese topics work end-to-end.
- Acceptance: repository tests for ranking/multi-candidate; Chinese topic
  fixture retrieves the expected block.

### Slice E — Trace, UI, and verification closeout

- Chat Trace detail renders the new tool kinds/loop rounds (read-only, no new
  free-text inputs beyond the chat composer).
- Postman: copy `docs/logs/postman/root.json` to a versioned collection and add
  chat cases: send/reply happy path, clarification envelope,
  insufficient-profile envelope, history-tool-visible trace read.
- Playwright browser validation of the chat flow (multi-turn coherence via the
  real UI) after service restart; provider gate check (`TEXT_BASE_URL`,
  `TEXT_ENDPOINT_ID`, `TEXT_API_KEY`) before any provider-backed run.
- Full gates: `pnpm typecheck`, `pnpm test`, `pnpm lint`, `git diff --check`,
  rg scan for stub/mock in production paths, module READMEs updated
  (`deepagent-runtime`, `provider-surface`, `contracts`, `db`, `worker`).

## 6. Sequencing and Risk

- Order: A -> B -> C -> D -> E. B and D can proceed in parallel after A.
- Slice C is the risk center: it changes the provider call shape. The
  deterministic fallback plus unchanged persistence contracts keep the API and
  UI stable; trace schema only gains tool rows.
- Provider preflight (D3) gates Slice C start per the External Provider Gate
  policy; if the endpoint lacks tool use, use the structured retrieval-plan
  variant and record it in the ADR.

## 7. Explicit Non-Goals

- No cross-session or cross-workspace history reads in P0.
- No memory writes from ordinary chat, no PersonaDocument writes from any chat
  path.
- No Trace Console write actions; no new free-text UI inputs.
- No replacement of Postgres product truth or repository-controlled contracts.
