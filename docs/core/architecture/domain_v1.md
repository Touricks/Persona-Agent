# Domain Architecture

Status: Accepted synthesis
Owner: Architecture maintainers
Last Updated: 2026-07-01
Applies To: Workspace, source, role, profile, chat, and trace domain model
Depends On: `docs/persona_memory_v10/architecture/00-system-overview.md`, `01-contracts-dto.md`, `02-persistence-postgres.md`
Blocks: UI migration and backend changes that need domain boundaries
Decision State: Accepted

## 1. Executive Summary

PersonaMemory is workspace-scoped. A workspace contains conversation sources,
workspace roles, profile build runs, PersonaDocument versions, PersonaHeads,
Persona Agents, chat sessions, and trace records.

## 2. Current Reality

The current implementation has durable rows and repository services for:

- workspaces and workspace counts;
- source documents, source speakers, canonical messages, import quality;
- workspace roles and speaker role bindings;
- profile build runs, steps, provider traces, observation records, merge results;
- PersonaVersionCommit, PersonaDocument, PersonaHead, profile blocks;
- Persona Agents, chat sessions, messages, tool calls, chat traces;
- queue outbox and worker runs.

## 3. Target State

The domain should stay understandable to users:

```text
Workspace
  Source
    Source Speaker
      Speaker Binding -> Workspace Role
  Workspace Role
    target -> PersonaDocument + Persona Agent
    context -> relationship counterpart only
    other -> excluded from profile memory
```

## 4. Contracts / Interfaces

Core participation enums:

```text
ConversationSourceKind = uploaded_conversation | agent_chat_transcript
RoleProfileClass = target | context | other
PersonaReplyStatus = answered | needs_clarification | insufficient_profile
SourceRetentionPolicy = discard_after_successful_merge | retain_until_user_deletes | retain_for_debug_window
```

## 5. Implementation Slices

- Workspace module.
- Source import.
- Role Registry and speaker binding.
- Profile Build and Profile Preview.
- Persona Chat and chat transcript import.
- Trace Console.

## 6. Acceptance Tests

- Other roles do not appear in Role Registry or PersonaDocument preview.
- Context roles cannot own PersonaDocument.
- RelationshipMemory is directed owner target -> counterpart.
- Explicit chat import does not directly write PersonaDocument.

## 7. Open Decisions

- Whether P1 exposes role promotion history after source discard.
- Whether UI uses "person" or "role" labels per screen.

## 8. Related Docs

- `docs/persona_memory_v10/product/PRD_v10.md`
- `docs/persona_memory_v10/adr/ADR-002-role-registry-and-profile-class.md`
- `docs/logs/task_summary/030-role-registry-binding-phase2-ux.md`
