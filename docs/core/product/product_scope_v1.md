# Product Scope

Status: Accepted synthesis
Owner: Product and engineering
Last Updated: 2026-07-02
Applies To: PersonaMemory v10 UI migration outcome and implementation handoff
Depends On: `docs/persona_memory_v10/product/PRD_v10.md`
Blocks: UI scope decisions
Decision State: Accepted

## 1. In Scope

| Module | Current product behavior | Target-state UI result |
|---|---|---|
| Workbench | Create, select, rename, delete, and bulk delete workspaces. | Workspace catalog is the first screen. |
| Workspace Home | Module launcher for Import, Roles, Profile Build, Profile Preview, Chat, Trace. | Workspace context, module readiness, and recent activity stay visible. |
| Import | Upload/paste Feishu text or canonical JSONL; show parsed result. | Upload and submit controls stay above long text areas. |
| Roles | Edit target/context role registry; bind source speakers with five decisions; separate pending and processed sources. | Pending work, processed history, and target/context/other semantics are visible. |
| Profile Build | Start build from processed sources and target roles; show run/step/domain explainability. | Seven workflow steps and five-domain progress are explained. |
| Profile Preview | Show active five-domain PersonaDocument for a selected target role. | Active/historical version timeline, restore confirmation, and five-domain dashboard are primary memory surfaces. |
| Persona Chat | Start sessions for target roles with active PersonaDocuments; send messages; show durable replies. | Chat remains secondary to memory readiness and never implies ordinary chat writes long-term memory. |
| Chat Import | Explicitly import a completed chat transcript to the source/profile-build workflow. | Import requires explicit confirmation and ownership policy copy. |
| Trace Console | Read-only audit of imports, profile builds, tools, workers, and chat traces. | Dense developer/evaluator inspection surface with read-only overview and detail routes. |

## 2. Out Of Scope

- Real IM platform integration.
- Proactive message delivery.
- Direct manual editing of PersonaDocument content.
- Manual DTO builder or `/test` product UI.
- Using Redis, BullMQ, local files, or DeepAgent memory as product truth.
- Storing raw conversation text as long-term product content by default.
- Letting generated Persona Agent messages update the simulated target profile.

## 3. Product Lifecycle

```text
Workspace
-> Source Import
-> Per-source Speaker Binding
-> Role Registry
-> target/context/other classification
-> Profile Build
-> PersonaDocument Version
-> PersonaHead active commit
-> Profile Preview
-> Persona Chat
-> Optional explicit chat transcript import
```

## 4. UI Migration Principle

The migrated UI foregrounds user tasks, not internal table names. Backend
identifiers remain available in Trace or compact metadata, but primary screens
explain what users can do next and why a module is ready, waiting, or
blocked.
