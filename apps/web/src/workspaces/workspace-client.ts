// Browser-side Workspace API client and catalog state helpers.
import {
  bulkDeleteWorkspacesResponseSchema,
  createWorkspaceResponseSchema,
  deleteWorkspaceResponseSchema,
  listWorkspacesResponseSchema,
  workspaceHomeSummaryResponseSchema,
  workspaceResponseSchema,
  type BulkDeleteWorkspacesResponse,
  type DeleteWorkspaceResponse,
  type Workspace,
  type WorkspaceActiveProfileSummary,
  type WorkspaceHomeSummary,
  type WorkspaceSummary
} from "@persona-memory/contracts";
import {
  invalidateWorkspaceShellIdentity,
  updateWorkspaceShellDisplayName
} from "./workspace-shell-cache";

export interface WorkspaceCatalogReadyState {
  status: "ready";
  workspaces: WorkspaceSummary[];
}

export interface WorkspaceApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export type WorkspaceCatalogState = { status: "loading" } | WorkspaceCatalogReadyState | WorkspaceApiErrorState;
export type BulkDeleteWorkspacesResult = BulkDeleteWorkspacesResponse | WorkspaceApiErrorState;

export type WorkspaceDetailState =
  | { status: "loading" }
  | { status: "ready"; workspace: Workspace; activeProfile?: WorkspaceActiveProfileSummary }
  | { status: "not-found"; workspaceId: string; message: string }
  | WorkspaceApiErrorState;

export type WorkspaceHomeState =
  | { status: "loading" }
  | { status: "ready"; summary: WorkspaceHomeSummary }
  | { status: "not-found"; workspaceId: string; message: string }
  | WorkspaceApiErrorState;

export interface WorkspaceApiClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
}

interface ApiErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
    issues?: unknown;
  };
}

interface JsonRequestSuccess {
  ok: true;
  body: unknown;
}

interface JsonRequestFailure {
  ok: false;
  error: WorkspaceApiErrorState;
}

type JsonRequestResult = JsonRequestSuccess | JsonRequestFailure;

// Loads the durable workspace catalog from the Product API.
export async function loadWorkspaceCatalog(options: WorkspaceApiClientOptions = {}): Promise<WorkspaceCatalogState> {
  const result = await requestJson("GET", "/api/workspaces", undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return {
      status: "ready",
      workspaces: listWorkspacesResponseSchema.parse(result.body).workspaces
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Creates a workspace from explicit user input.
export async function createWorkspace(displayName: string, options: WorkspaceApiClientOptions = {}): Promise<WorkspaceDetailState> {
  const result = await requestJson("POST", "/api/workspaces", { displayName }, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    const record = createWorkspaceResponseSchema.parse(result.body).workspace;

    return {
      status: "ready",
      // A freshly created workspace may omit lastActivityAt; creation itself is the first activity.
      workspace: { ...record, lastActivityAt: record.lastActivityAt ?? record.createdAt }
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Loads one workspace by durable id.
export async function loadWorkspace(workspaceId: string, options: WorkspaceApiClientOptions = {}): Promise<WorkspaceDetailState> {
  const result = await requestJson("GET", `/api/workspaces/${encodeURIComponent(workspaceId)}`, undefined, options);
  if (!result.ok) {
    return result.error.errorCode === "WORKSPACE_NOT_FOUND"
      ? { status: "not-found", workspaceId, message: result.error.message }
      : result.error;
  }

  try {
    const response = workspaceResponseSchema.parse(result.body);

    return {
      status: "ready",
      workspace: response.workspace,
      ...(response.activeProfile === undefined ? {} : { activeProfile: response.activeProfile })
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Loads the workspace home module state owned by the Product API.
export async function loadWorkspaceHomeSummary(workspaceId: string, options: WorkspaceApiClientOptions = {}): Promise<WorkspaceHomeState> {
  const result = await requestJson("GET", `/api/workspaces/${encodeURIComponent(workspaceId)}/home-summary`, undefined, options);
  if (!result.ok) {
    return result.error.errorCode === "WORKSPACE_NOT_FOUND"
      ? { status: "not-found", workspaceId, message: result.error.message }
      : result.error;
  }

  try {
    return {
      status: "ready",
      summary: workspaceHomeSummaryResponseSchema.parse(result.body).summary
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Renames one workspace through the PATCH route.
export async function renameWorkspace(
  workspaceId: string,
  displayName: string,
  options: WorkspaceApiClientOptions = {}
): Promise<WorkspaceDetailState> {
  const result = await requestJson("PATCH", `/api/workspaces/${encodeURIComponent(workspaceId)}`, { displayName }, options);
  if (!result.ok) {
    return result.error.errorCode === "WORKSPACE_NOT_FOUND"
      ? { status: "not-found", workspaceId, message: result.error.message }
      : result.error;
  }

  try {
    const workspace = workspaceResponseSchema.parse(result.body).workspace;
    // Keep the shell identity cache in step so the sidebar reflects the new name without a flash.
    updateWorkspaceShellDisplayName(workspaceId, workspace.displayName);

    return {
      status: "ready",
      workspace
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Deletes one workspace through the Product API.
export async function deleteWorkspace(
  workspaceId: string,
  options: WorkspaceApiClientOptions = {}
): Promise<DeleteWorkspaceResponse | WorkspaceApiErrorState> {
  const result = await requestJson("DELETE", `/api/workspaces/${encodeURIComponent(workspaceId)}`, undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    const response = deleteWorkspaceResponseSchema.parse(result.body);
    invalidateWorkspaceShellIdentity(workspaceId);

    return response;
  } catch (error) {
    return responseParseError(error);
  }
}

// Deletes multiple workspaces through the Product API bulk delete route.
export async function bulkDeleteWorkspaces(
  workspaceIds: readonly string[],
  options: WorkspaceApiClientOptions = {}
): Promise<BulkDeleteWorkspacesResult> {
  const result = await requestJson("POST", "/api/workspaces/bulk-delete", { workspaceIds }, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    const response = bulkDeleteWorkspacesResponseSchema.parse(result.body);
    for (const deletedWorkspaceId of response.deletedWorkspaceIds) {
      invalidateWorkspaceShellIdentity(deletedWorkspaceId);
    }

    return response;
  } catch (error) {
    return responseParseError(error);
  }
}

// Removes a deleted workspace from the current catalog state.
export function removeWorkspaceFromCatalog(workspaces: readonly WorkspaceSummary[], workspaceId: string): WorkspaceSummary[] {
  return workspaces.filter((workspace) => workspace.id !== workspaceId);
}

// Replaces or inserts an updated workspace in the current catalog state.
export function upsertWorkspaceInCatalog(workspaces: readonly WorkspaceSummary[], workspace: Workspace): WorkspaceSummary[] {
  const nextWorkspace: WorkspaceSummary = workspace;
  const existingIndex = workspaces.findIndex((item) => item.id === workspace.id);
  if (existingIndex === -1) {
    return [nextWorkspace, ...workspaces];
  }

  return workspaces.map((item) => (item.id === workspace.id ? { ...item, ...nextWorkspace, counts: item.counts } : item));
}

// Resolves the browser API base URL, defaulting to same-origin Next proxy routes.
export function resolvePersonaMemoryWebApiBaseUrl(env: Record<string, string | undefined> = process.env): string {
  return env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL ?? "";
}

// Builds an absolute or same-origin API URL from a route path.
export function buildWebApiUrl(path: string, apiBaseUrl: string): string {
  if (apiBaseUrl.length === 0) {
    return path;
  }

  return new URL(path, apiBaseUrl).toString();
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "DELETE" | "GET" | "PATCH" | "POST",
  path: string,
  payload: unknown,
  options: WorkspaceApiClientOptions
): Promise<JsonRequestResult> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();
  const init: RequestInit = {
    method,
    headers: {
      "content-type": "application/json"
    }
  };

  if (payload !== undefined) {
    init.body = JSON.stringify(payload);
  }

  try {
    const response = await fetcher(buildWebApiUrl(path, apiBaseUrl), init);
    const body = await readResponseJson(response);
    if (!response.ok) {
      return {
        ok: false,
        error: apiErrorFromResponse(response.status, body)
      };
    }

    return { ok: true, body };
  } catch (error) {
    return {
      ok: false,
      error: {
        status: "error",
        errorCode: "API_UNAVAILABLE",
        message: error instanceof Error ? error.message : "Workspace API is unavailable."
      }
    };
  }
}

// Reads response JSON while tolerating empty or malformed error bodies.
async function readResponseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// Converts a Product API error envelope into a displayable workspace error.
function apiErrorFromResponse(statusCode: number, body: unknown): WorkspaceApiErrorState {
  const envelope = body as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "WORKSPACE_API_ERROR";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : `Workspace API returned ${statusCode}.`;
  const issues = Array.isArray(envelope.error?.issues) ? normalizeIssues(envelope.error.issues) : undefined;

  return {
    status: "error",
    errorCode: code,
    message,
    statusCode,
    ...(issues === undefined ? {} : { issues })
  };
}

// Normalizes validation issues from API envelopes for compact rendering.
function normalizeIssues(issues: unknown[]): Array<{ path: string; message: string }> {
  return issues.flatMap((issue) => {
    if (typeof issue !== "object" || issue === null) {
      return [];
    }

    const candidate = issue as { path?: unknown; message?: unknown };
    if (typeof candidate.path !== "string" || typeof candidate.message !== "string") {
      return [];
    }

    return [{ path: candidate.path, message: candidate.message }];
  });
}

// Builds the UI error shown when a successful response fails contract validation.
function responseParseError(error: unknown): WorkspaceApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Workspace API returned an unexpected response."
  };
}
