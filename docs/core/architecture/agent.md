# Agent Runtime Architecture

Status: Accepted synthesis (rewritten 2026-07-06 to reflect the LangChain runtime and tool surface v2)
Owner: Agent/runtime maintainers
Last Updated: 2026-07-12
Applies To: Provider surfaces, DeepAgent orchestration, Persona Chat, Profile Build extraction
Depends On: `techstack/04-deepagent-toolcall-runtime.md`, `techstack/08-prompt-tool-surface-registry.md`, `../decisions/ADR-008` ~ `ADR-013`, `ADR-017`, `ADR-018`, `ADR-019`
Blocks: Persona Chat and provider-backed changes
Decision State: Accepted

## 1. Executive Summary

"DeepAgent" is the product noun for the orchestrator (ADR-006/011). It is
implemented on LangChain standard components: `createReactAgent` from
`@langchain/langgraph/prebuilt` with a custom Ark Responses chat model adapter
(ADR-008/009). It orchestrates memory read tools, reply-status assessment, and
trace persistence. It does not own product memory; Postgres remains truth.

## 2. Current Reality

Implemented Persona Chat chain (two-phase):

```text
user message
-> chat-response queue (outbox)
-> PersonaChatOrchestrator (packages/deepagent-runtime)
-> role/session/commit resolution
-> Phase 1: LangChain createReactAgent loop (checkpointer: false, trace via PersonaChatTraceBuffer, ADR-010)
     tool surface v2 (ADR-017):
       list_workspace_roles
       search_relationship_memory / search_topic_memory / search_decision_memory   (growth domains; RAG-backed per ADR-018)
       list_history_sessions / get_history_messages                                (session episodic records, ADR-003 Addendum)
       assess_persona_reply_status   (status locked here, tool-owned, ADR-005)
       emit_persona_reply_signals    (exit tool)
-> Phase 2: deterministic final reply provider call
     prompt surface persona.reply.generate.v1 -> canonical template prompt.persona.reply.generate.v1
     Voice-Core personaIdentity spliced into the TRUE system position through the independently
     versioned compose-persona-supply.v6 layout (ADR-017)
-> validated final output (Zod contracts; reply must not claim to be the real person)
-> persona_agent message + tool calls + chat trace (Postgres)
```

Notes:

- `role_profile` / `dialogue_style` are no longer fetched by tools; they are
  deterministically injected into the system prompt (ADR-017).
- Memory search tools for growth domains (relationship/topic/decision) are
  backed by Qdrant + Byte Ark embedding (`EMBEDDING_*`), per ADR-018 Addendum;
  vectors never enter the document hash.
- PersonaDocument v12 memory layout (object→content map; decision flat-append)
  per ADR-019 governs what the tools read.

Profile Build extraction shares the same agentic runtime shape (ADR-012):
`PROFILE_BUILD_RUNTIME=fixed|langchain`, per-section extraction with a
deterministic dry-run verify tool in the loop (ADR-013). `fixed` remains the
default after the B5 kill-criterion verdict (ADR-016). Merge stays structured,
never agent-ized (ADR-014).

## 3. Invariants (unchanged)

- provider inputs are assembled from repository-controlled prompts and tool
  output;
- provider outputs are parsed through Zod contracts;
- final response cannot overwrite tool-produced `PersonaReplyStatus`;
- ordinary chat never writes long-term memory;
- explicit chat import / eligible session precipitation (ADR-003 Addendum)
  becomes a conversation source for the Profile Build workflow;
- LangGraph checkpointer is never product truth: `checkpointMode` is
  `trace_only`, `PostgresSaver` and LangSmith tracing are forbidden (ADR-010).

## 4. Contracts / Interfaces

Key surfaces (registered in `packages/ai`, see `active-versions.ts`):

- `persona.reply.generate.v1` -> `prompt.persona.reply.generate.v1` + `schema.persona.reply.generate.input.v3`
- `persona.reply_signals.emit.v1` -> `prompt.persona.chat_agent.system.v1`
- Prompt lineage is a canonical-v1 baseline. Supply layout and input/output schema identities are
  independent contracts; runtime behavior must not branch on `promptVersion`.
- Tool schemas for the v2 tool surface in `packages/ai/src/tools/persona-chat-tools.ts`
- Memory read tools return string-form blocks/records, never raw DTO/DB rows.

## 5. Implementation Slices

- Provider readiness before implementation (TEXT_*; EMBEDDING_* + qdrant since chat E4, see ADR-018 Addendum).
- Test-only provider mocks allowed only at true external boundaries.
- Drift scans for fake/mock/stub in production paths.
- Trace records must cite used memory records and tool calls.

## 6. Acceptance Tests

- Reply-status toolcall happens before final response (enforced; see
  `reply-status-enforcement.test.ts`, `fixed-plan-parity.test.ts`).
- Insufficient profile returns `insufficient_profile` without hallucinated claims.
- Ambiguous role/topic returns `needs_clarification`.
- Chat worker duplicate delivery is idempotent.

## 7. Open Decisions

- Chat E7 closeout scope (blind test #2, default-switch review) — see
  `modules/chat/chat-execution-plan.md`.
- Whether evaluator mode surfaces provider summaries directly in Profile Build.

## 8. Related Docs

- `../decisions/ADR-005-reply-status-as-toolcall.md`, `ADR-006`, `ADR-008` ~ `ADR-013`, `ADR-016` ~ `ADR-019`
- `modules/chat/README.md`(现行 chat 模块索引), `modules/chat/chat-execution-plan.md`
- `docs/logs/task_summary/042-chat-response-worker-orchestrator.md`（历史）
