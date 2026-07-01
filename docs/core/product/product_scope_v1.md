# Product Scope

Status: Accepted synthesis
Owner: Product and engineering
Last Updated: 2026-07-01
Applies To: PersonaMemory v10 UI migration and implementation handoff
Depends On: `docs/persona_memory_v10/product/PRD_v10.md`
Blocks: UI scope decisions
Decision State: Accepted

## 1. In Scope

| Module | Current product behavior | UI migration focus |
|---|---|---|
| Workbench | Create, select, rename, delete, and bulk delete workspaces. | Make the workspace catalog feel like the first screen. |
| Workspace Home | Module launcher for Import, Roles, Profile Build, Profile Preview, Chat, Trace. | Keep workspace context visible. |
| Import | Upload/paste Feishu text or canonical JSONL; show parsed result. | Keep upload and submit controls above long text areas. |
| Roles | Edit target/context role registry; bind source speakers with five decisions; separate pending and processed sources. | Make pending work and processed history obvious. |
| Profile Build | Start build from processed sources and target roles; show run/step/domain explainability. | Explain seven workflow steps and five-domain progress. |
| Profile Preview | Show active five-domain PersonaDocument for a selected target role. | Make it the primary memory dashboard, not Trace. |
| Persona Chat | Start sessions for target roles with active PersonaDocuments; send messages; show durable replies. | Chat should feel secondary to memory readiness, not fake-ready. |
| Chat Import | Explicitly import a completed chat transcript to the source/profile-build workflow. | Require clear confirmation and ownership policy. |
| Trace Console | Read-only audit of imports, profile builds, tools, workers, and chat traces. | Dense developer/evaluator inspection surface. |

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

The migrated UI should foreground user tasks, not internal table names. Backend
identifiers remain available in Trace or compact metadata, but primary screens
should explain what users can do next and why a module is ready, waiting, or
blocked.
