# Workspace Bulk Delete Design

Status: implementation slice design
Date: 2026-06-30

## Scope

Add Workbench Landing multi-select deletion for durable Postgres-backed workspaces.

In scope:
- multi-select UI state on `/`;
- `POST /api/workspaces/bulk-delete`;
- contract-backed request and response schemas;
- all-or-nothing workspace deletion through `WorkspaceService` and `WorkspaceRepository`;
- reuse existing workspace cascade behavior.

Out of scope:
- role binding;
- profile build;
- profile merge;
- persona chat;
- proactive messages;
- `/test`;
- MUI hydration/provider infrastructure.

## Contract

Request:

```ts
{
  workspaceIds: string[];
}
```

Rules:
- `workspaceIds` is non-empty;
- ids must be unique;
- max count is 50;
- invalid payload returns stable validation error.

Response:

```ts
{
  deletedWorkspaceIds: string[];
  deletedAt: string;
}
```

## API

Use:

```http
POST /api/workspaces/bulk-delete
```

Do not use `DELETE` with a JSON body for this feature.

Missing workspace behavior:
- if any requested id is missing, return `WORKSPACE_NOT_FOUND`;
- include the missing ids in the error message or validation issues;
- delete no workspace rows.

## Repository And Service

`WorkspaceService.deleteWorkspaces(workspaceIds)` validates the bulk request and delegates to `WorkspaceRepository.deleteWorkspacesCascade(workspaceIds)`.

`WorkspaceRepository.deleteWorkspacesCascade(workspaceIds)`:
- runs one transaction;
- locks all requested workspace rows before deletion;
- checks for missing ids before deleting;
- deletes the `workspaces` root rows and relies on existing FK cascade for workspace-scoped rows.

## Workbench UX

Workbench Landing adds:
- checkbox per workspace card;
- select all visible workspaces;
- clear selection;
- selected count;
- Delete selected button disabled when nothing is selected;
- confirmation dialog with selected count, small selected-name list, and workspace-scoped product data warning.

After success:
- refresh catalog from backend;
- clear selection;
- show success state.

On `WORKSPACE_NOT_FOUND`:
- refresh catalog from backend;
- show a clear error message;
- do not remove selected cards optimistically.
