---
type: feat
scope: chat
layers: [docs]
status: completed
date: 2026-06-30
---

# Agentopia Mapping for PersonaMemory v10

Status: reference mapping, not product truth

## 1. Why Agentopia matters

Agentopia is useful because it separates an agent into stable profile, relationship memory, dynamic state, context management, and memory files. PersonaMemory should borrow this structure, not the full simulation engine.

PersonaMemory is not building a society of autonomous agents. It is building a single-workspace product where user-uploaded real conversations create profile memory for specific target roles.

## 2. Borrowed ideas

| Agentopia idea | PersonaMemory v10 design |
|---|---|
| Profile | `RoleProfile`, with identity facts, values/motivations, preferences/boundaries. |
| Social relationships via memory | Directed `RelationshipMemory(ownerTargetRoleId -> counterpartRoleId)`. |
| Memory files: general / characters / others | `RoleProfile`, `RelationshipMemory[]`, and `TopicMemory[]` as structured read models and string `ProfileBlock` tool results. |
| Context management | DeepAgent orchestrator retrieves only required profile blocks and status decision before final reply. |
| Text-message style contact | Persona Agent Card and Persona Chat; future friend/contact list and proactive message candidates. |
| Profile update | Conversation source → profile extraction → merge → PersonaDocument version. |
| Response verification | Reply-status toolcall and trace; final response must respect profile sufficiency and ambiguity. |

## 3. Not borrowed in P0

| Agentopia feature | PersonaMemory decision |
|---|---|
| Autonomous world simulation | Out of scope. |
| Weekly Plan / Contact / Activity / Review loop | Out of scope. Persona Chat is user-initiated in P0. |
| Economy, career, assets, position, possessions | Out of scope. |
| Fulfillment, vitality, skills, dynamic state numeric systems | Out of scope for P0 product facts. |
| Life reward and reward training | Out of scope. |
| Agent autonomous memory writes | Replaced with service-controlled Profile Build workflow and versioned PersonaDocument. |
| Environment model as generative world engine | Not used. Verification is service/tool controlled. |

## 4. Five-domain mapping

| PersonaMemory domain | Agentopia inspiration | Difference |
|---|---|---|
| `RoleProfile` | Agent profile | Removes numeric traits, talents, skills, assets, position, fulfillment, vitality. |
| `DialogueStyleProfile` | Role-playing fidelity and communication traces | Focuses on observed chat style from uploaded conversations. |
| `DecisionActionProfile` | Plan/activity/review behavior | Stores inferred decision/action patterns, not simulated schedules. |
| `RelationshipMemory[]` | `characters/<who>` memory files | Directed, owner-owned, product-readable; not autonomously written by the agent. |
| `TopicMemory[]` | `general` and `others/<topic>` memory | Stores recurring topics and ongoing threads, not evidence gaps. |

## 5. Data management lessons

Agentopia's run directories and memory files suggest a useful separation of concerns:

```text
run config / source manifest
profile memory
relationship memory
topic/general memory
activity/generation traces
metrics and reports
```

PersonaMemory maps this to:

```text
Postgres product truth:
- workspace roles
- source metadata and retention manifests
- profile build runs
- persona version commits
- persona documents
- heads
- chat sessions and traces

Redis/BullMQ runtime:
- workflow job transport
- attempts/backoff/events
- short-lived caches only

Local developer workspaces:
- `.persona/traces/` trace artifacts
- `.persona/documents/` test/template documents
```

## 6. Guardrail

Do not let Agentopia's file-based memory autonomy leak into P0 PersonaMemory. PersonaMemory's long-term product memory is `PersonaDocument`, produced by controlled workflow and stored in Postgres. DeepAgent memory, filesystem backends, local trace files, and Redis caches are not product truth.
