# Product Scope

Status: Accepted synthesis
Owner: Product and engineering
Last Updated: 2026-07-02
Applies To: PersonaMemory v10 UI migration outcome and implementation handoff
Depends On: `docs/customers/PRD_v10.md`
Blocks: UI scope decisions
Decision State: Accepted

## 1. In Scope

| Module | Current product behavior | Target-state UI result |
|---|---|---|
| Workbench | Create, select, rename, delete, and bulk delete workspaces. Workspace display names are limited to 1-15 characters (input counter plus contract/API validation). | Workspace catalog is the first screen. |
| Workspace Home | Module launcher for Import, Roles, Profile Build, Profile Preview, Chat, Trace. | Workspace context, module readiness, and recent activity stay visible; recent activity collapses to the newest entry with an Expand dialog; the sidebar shows the newest profile commit. |
| Import | Upload/paste Feishu text or canonical JSONL; show parsed result. | Upload and submit controls stay above long text areas. |
| Roles | Edit target/context role registry; bind source speakers with five decisions; separate pending and processed sources. | Pending work stays fully visible (never collapsed); processed history collapses to the newest source with an Expand dialog; target/context/other semantics use user language ("Target = gets a full Persona profile and can chat"). |
| Profile Build | Start build from processed sources and target roles; show run/step/domain explainability. Failed runs surface a durable `failed` status with a redacted failure code. | Seven workflow steps collapse to the current step (full timeline in the Expand dialog); scope processed sources collapse to the newest; five-domain progress is explained. |
| Profile Preview | Show active five-domain PersonaDocument for a selected target role. | Version timeline collapses to the active version (full history in the Expand dialog); restore confirmation and five-domain dashboard are primary memory surfaces. |
| Persona Chat | Start sessions for target roles with active PersonaDocuments; send messages; show durable replies. Reply status is polled every 2 seconds; completed replies appear without manual refresh and failed replies show a failure state. | Chat remains secondary to memory readiness and never implies ordinary chat writes long-term memory. |
| Chat Import | Explicitly import a completed chat transcript to the source/profile-build workflow. | Import requires explicit confirmation and ownership policy copy. |
| Trace Console | Read-only audit of imports, profile builds, tools, workers, and chat traces. | Dense developer/evaluator inspection surface; the event timeline collapses to the newest event (full timeline in a draggable read-only dialog; selecting an event closes the dialog); overview and detail routes stay read-only. |
| Transfer (accepted 2026-07-07, not yet implemented) | Export workspace/person memory as a head-snapshot JSON file; import it as a new workspace (Workbench entry) or as a new/promoted person in an existing workspace. Imported persons are first-class (bindable, buildable, chattable). | Standalone stage at `/workspaces/:workspaceId/transfer` plus a Workbench "import workspace from file" entry. See `PRD_transfer_v1.md` and ADR-020. |

UI terminology: the domain entity `PersonaDocument` is rendered in user-facing
copy as "Persona profile" / "profile version" (2026-07-02 copy cleanup).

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

(independent stage) Transfer: export workspace/person memory <-> import as
new workspace or new/promoted person (see PRD_transfer_v1.md, ADR-020)
```

## 4. UI Migration Principle

The migrated UI foregrounds user tasks, not internal table names. Backend
identifiers remain available in Trace or compact metadata, but primary screens
explain what users can do next and why a module is ready, waiting, or
blocked.
