# Task 027 Report: Roles Source Binding Flow

Date: 2026-06-30

## Summary

This report documents the plan behind the Roles page source-binding fix.

The user-visible problem was:

```text
Import parses a source successfully.
User clicks Go to Roles.
The uploaded content appears to disappear because Roles still shows 0 sources.
```

The planned fix is not to change parsing. The parser and import persistence already work.
The fix is to connect the next workflow step: source speaker binding inside the selected workspace.

## Problem Being Solved

After import succeeds, the Import result panel correctly displays:

- `sourceDocumentId`
- filename
- workspace id
- canonical message count
- source speaker count
- parse quality

However, when the user clicks `Go to Roles`, the Roles page previously rendered a static shell:

- target roles: `0 sources`
- context roles: `0 sources`
- other roles: `0 sources`
- no imported source list
- no source speaker list
- no binding actions

This made the imported file look as if it had been lost, even though the data had been persisted.

The issue blocked the required v10 product lifecycle:

```text
Workspace
-> Upload Conversation Source
-> Per-source Speaker Binding
-> Workspace Role Registry
-> Role Classification
-> Profile Build
```

## Diagnosis

The bug was an integration gap, not a parser failure.

Evidence from the live workspace showed:

- the imported source had persisted source metadata;
- canonical messages existed for the imported source;
- source speakers existed for the imported source;
- workspace roles and speaker bindings were still empty because the user had not been given a binding UI yet.

The root causes were:

1. **Static Roles UI**
   - `WorkspaceRolesPage` read fixed shell data from `src/shell/read-model.ts`.
   - It never called the Product API.
   - It always rendered `0 sources` regardless of imported source state.

2. **Runtime service injection gap**
   - Fastify role routes were registered.
   - Tests injected `RoleBindingService` manually.
   - The real runtime API factory did not inject `RoleBindingService`, so live role endpoints returned `API_DEPENDENCY_MISSING`.

3. **Missing source binding summary read model**
   - Existing API could list roles and speakers for one source document.
   - There was no workspace-level source list for Roles to choose from.
   - The UI had no way to show binding progress per imported source.

4. **Navigation lost source context**
   - `Go to Roles` linked only to `/workspaces/:workspaceId/roles`.
   - It did not carry the imported `sourceDocumentId`.
   - Roles could not prioritize the source the user had just imported.

## Solution Approach

The solution connects the smallest complete data-backed path from import success to speaker binding.

### 1. Preserve Import As Source Truth

Import remains responsible for:

- normalizing Feishu text or canonical JSONL;
- writing source metadata;
- writing source speakers;
- writing canonical messages;
- writing import quality.

No parser behavior, source format handling, raw text storage behavior, or import response shape is weakened.

### 2. Add Source Binding Summary Read Model

Roles needs a workspace-level read model that answers:

```text
Which imported sources exist in this workspace?
How many speakers were detected?
How many speakers are confirmed?
How many canonical messages exist?
Which source should the user bind next?
```

The added source binding summary shape is:

```ts
{
  sourceDocumentId: string;
  filename?: string;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
  lifecycleStatus: "staged" | "building" | "merged" | "discarded" | "failed";
  speakerCount: number;
  confirmedBindingCount: number;
  canonicalMessageCount: number;
  createdAt: string;
}
```

This read model is metadata-only. It does not expose raw uploaded text.

### 3. Wire Runtime Role Binding Services

Runtime API startup must create:

- `RoleRepository`
- `RoleBindingService`

and pass `roleBindingService` into `createApiApp`.

This removes the live `API_DEPENDENCY_MISSING` failure for role and binding routes and aligns runtime behavior with existing API integration tests.

### 4. Keep Product API As The Source Of UI State

The web app should read Roles state through same-origin Next proxy routes:

```http
GET  /api/workspaces/:workspaceId/sources
GET  /api/workspaces/:workspaceId/roles
GET  /api/workspaces/:workspaceId/sources/:sourceDocumentId/speakers
POST /api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings
```

The browser client validates all responses with `@persona-memory/contracts`.

The UI must not synthesize role, source, or speaker DTOs in product state.

### 5. Preserve Source Context During Navigation

Import success should link to:

```text
/workspaces/:workspaceId/roles?sourceDocumentId=:sourceDocumentId
```

Roles should:

- select the `sourceDocumentId` from the query when valid;
- fall back to the latest source when the query is absent or stale;
- still show the full imported source list.

### 6. Replace Static Roles Shell With Binding UI

The Roles page should become a data-backed source speaker binding workspace:

- source list with binding progress;
- active source speaker list;
- current binding status per speaker;
- role count summary by `target`, `context`, and `other`;
- actions:
  - `create_new`
  - `bind_existing`
  - `unknown`
  - `ignore`

For `create_new`, the UI should use the `sourceSpeakerLabel` as the default role display name and alias. The user only chooses the role class through explicit buttons. This avoids adding a free custom text input outside the agent-question workflow.

## Non-Goals

This plan does not:

- auto-generate workspace roles;
- auto-bind speakers;
- start Profile Build;
- create PersonaDocuments;
- call external providers;
- add raw source text display;
- add a new DB table or migration;
- implement role merge/split suggestions.

The fix ends at confirmed source speaker binding.

## Expected User Journey

```text
1. User imports Feishu text.
2. Import result shows parsed source metadata.
3. User clicks Go to Roles.
4. Roles opens with the imported source selected.
5. User sees all detected source speakers.
6. User creates or selects workspace roles for those speakers.
7. Binding progress changes from 0/N to confirmed counts.
8. The source is visibly still present and ready for the next workflow step.
```

## Validation Strategy

The plan requires validation at each boundary:

- contracts parse the source binding summary DTO;
- repository query returns source, speaker, canonical message, and binding counts;
- runtime app readiness includes `role-binding-service`;
- Product API `GET /sources` reflects binding progress;
- Next proxy routes forward role and binding requests;
- browser client maps Product API errors such as `API_DEPENDENCY_MISSING`;
- Roles UI renders source list, active speakers, empty state, and API error state;
- manual browser smoke proves Import -> Go to Roles -> bind speaker works.

The completed implementation evidence is recorded in:

```text
docs/logs/task_summary/027-roles-source-binding-ui.md
```

## Residual Risks

- The current UI creates roles from source speaker labels only. Future UX may need controlled rename/edit flows, but that should be a separate Role Registry enhancement.
- Binding existing roles is rendered as one button per role. This is sufficient for the current small-workspace P0 flow, but larger workspaces may need search or grouped role selection.
- Profile Build remains separate. A future step must make the post-binding transition to Profile Build explicit without auto-starting provider-backed work.
