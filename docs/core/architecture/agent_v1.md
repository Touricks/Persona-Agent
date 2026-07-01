# Agent Runtime Architecture

Status: Accepted synthesis
Owner: Agent/runtime maintainers
Last Updated: 2026-07-01
Applies To: Provider surfaces, DeepAgent orchestration, Persona Chat
Depends On: `docs/persona_memory_v10/architecture/04-deepagent-toolcall-runtime.md`, `08-prompt-tool-surface-registry.md`
Blocks: Persona Chat and provider-backed changes
Decision State: Accepted

## 1. Executive Summary

DeepAgent orchestrates profile read tools, reply-status assessment, provider
reply generation, and trace persistence. It does not own product memory.

## 2. Current Reality

Implemented Persona Chat chain:

```text
user message
-> chat-response queue
-> PersonaChatOrchestrator
-> role/session/commit resolution
-> profile read tools
-> assess_persona_reply_status
-> provider prompt persona.reply.generate.v1
-> validated final output
-> persona_agent message + tool calls + chat trace
```

## 3. Target State

All provider-backed behavior must stay contract parsed:

- provider inputs are assembled from repository-controlled prompts and tool
  output;
- provider outputs are parsed through Zod contracts;
- final response cannot overwrite tool-produced `PersonaReplyStatus`;
- ordinary chat never writes long-term memory;
- explicit chat import becomes a conversation source for the Profile Build
  workflow.

## 4. Contracts / Interfaces

Key surfaces:

- `persona.reply.generate.v1`
- `prompt.persona.reply.generate.v1`
- `schema.persona.reply.generate.output.v1`
- `assess_persona_reply_status`
- Profile read tools returning string `ProfileBlock` values.

## 5. Implementation Slices

- Provider readiness before implementation.
- Test-only provider mocks allowed only at true external boundaries.
- Drift scans for fake/mock/stub in production paths.
- Trace records must cite used profile blocks and tool calls.

## 6. Acceptance Tests

- Reply-status toolcall happens before final response.
- Insufficient profile returns `insufficient_profile` without hallucinated claims.
- Ambiguous role/topic returns `needs_clarification`.
- Chat worker duplicate delivery is idempotent.

## 7. Open Decisions

- Whether P1 adds richer role/topic disambiguation UI.
- Whether evaluator mode surfaces provider summaries directly in Profile Build.

## 8. Related Docs

- `docs/persona_memory_v10/adr/ADR-005-reply-status-as-toolcall.md`
- `docs/persona_memory_v10/adr/ADR-006-deepagent-is-orchestrator-not-truth.md`
- `docs/logs/task_summary/042-chat-response-worker-orchestrator.md`
