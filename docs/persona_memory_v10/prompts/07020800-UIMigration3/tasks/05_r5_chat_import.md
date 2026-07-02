# 05 — R5 Persona Chat and Explicit Chat Transcript Import

You are executing PersonaMemory UI Migration R5: Persona Chat and Explicit Chat Transcript Import Design-Parity Sprint.

Use `00_universal_design_parity_contract.md`.

Do not start this sprint unless R4 passed.

## Routes in Scope

- `/workspaces/[workspaceId]/chat`
- `/workspaces/[workspaceId]/chat/[sessionId]`
- explicit chat transcript import modal/flow inside chat

## Design Sources

Read relevant sections and surrounding context from:

- `docs/reference/UI_design/project/PersonaMemory Observatory.dc.html`
- local imports, especially `support.js`

Locate sections using anchors:

```bash
rg -n "Chat|Persona Chat|Memory|ProfileBlock|Transcript|Import|session|composer|message|reply status|insufficient|clarification|answered" docs/reference/UI_design/project/PersonaMemory\ Observatory.dc.html
```

Read the surrounding section top-to-bottom.

## Pre-implementation Route Composition Audit

Before coding, report:

- active chat landing route file;
- active chat session route file;
- active visual components;
- old Chat visual bodies to retire;
- session/message/status APIs to preserve;
- transcript import API/flow to preserve;
- target design section(s).

## Objective

Replace the current Persona Chat visible UI with the Observatory contact/chat/memory layout while preserving backend/tool-owned chat behavior.

## Visual Targets

- Contact / target list or Persona Agent cards.
- Active target and active profile/version context.
- Chat session list.
- Three-column or responsive layout:
  - contacts / sessions;
  - chat thread and composer;
  - memory/status panel.
- Message bubbles styled to Observatory.
- Reply status chip:
  - `answered`;
  - `needs_clarification`;
  - `insufficient_profile`.
- Memory/ProfileBlock disclosure panel.
- Trace link per message or response.
- Pending / failed / retry states.
- Explicit transcript import confirmation modal.
- Import progress/result/history if API provides it.

## Data/API Constraints

- Chat UI uses real sessions/messages/status APIs.
- Reply status display must be backend/tool-produced.
- Final response UI must not invent or overwrite `replyStatus`.
- Do not pass raw PersonaDocument JSON or DB rows into prompts.
- Ordinary chat must not update long-term memory.
- Explicit chat transcript import requires user confirmation.
- Imported chat may update only user-owned profile / user-owned RelationshipMemory.
- `persona_agent` messages are context only.
- Do not fake sessions, messages, statuses, profile blocks, or trace links.

## Implementation Priority

1. Route composition replacement.
2. Visual parity of chat landing/session layout.
3. Memory/status panel.
4. Reply status chip wiring.
5. Transcript import modal polish.
6. No runtime semantics changes unless the bug is obvious and tightly scoped.

## Current UI Decommission

Stop rendering old chat page body composition as active UI.

Final response must list:

- old chat landing body retired/no longer active;
- old chat session body retired/no longer active;
- data hooks/API clients preserved;
- reply status data source;
- transcript import flow preserved;
- any temporary coexistence with reason and deadline.

## Acceptance Checklist

- [ ] Chat pages visibly match Observatory chat target.
- [ ] Active routes no longer render old Chat body composition.
- [ ] Target/contact cards are data-backed.
- [ ] Message thread and composer are target-styled.
- [ ] Reply status chip appears from real backend/status data.
- [ ] Memory panel uses ProfileBlock/read-model summaries, not raw DB rows.
- [ ] Explicit import copy clearly says ordinary chat does not write memory.
- [ ] No fake sessions/messages/statuses/profile blocks.
- [ ] Runtime/status/memory boundaries are preserved.

## Checks

```bash
npx -y pnpm@9.15.4 typecheck
npx -y pnpm@9.15.4 test
npx -y pnpm@9.15.4 lint
git diff --check

rg -n "replyStatus|PersonaReplyStatus|assess_persona_reply_status" apps packages -g '*.ts' -g '*.tsx'
rg -n "PersonaDocument|persona_documents|raw profile|rawProfile|DB row" apps/web/src/chat packages/deepagent-runtime packages/contracts -g '*.ts' -g '*.tsx' || true
rg -n "chat-transcript-import|agent_chat_transcript|persona_agent|ordinary chat|long-term memory" apps packages docs/core docs/persona_memory_v10 -i
rg -n "mock|fake|dummy|placeholder" apps packages -g '*.ts' -g '*.tsx' -i
rg -n "PersonaChatPage|PersonaChatSessionPage" apps/web/app apps/web/src -g '*.ts' -g '*.tsx'
```

## Browser Evidence

Capture screenshots for:

- `/workspaces/[workspaceId]/chat`
- `/workspaces/[workspaceId]/chat/[sessionId]` if a session is reachable
- transcript import confirmation modal if reachable

## Stop Gate

Do not continue to R6 if old Chat body remains active, if reply status is UI/final-response-owned, if ordinary chat writes memory, if fake chat data is introduced, or if checks fail due to this sprint.
