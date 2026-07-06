// Browser-side Role Registry API client for source speaker binding.
import {
  confirmSpeakerBindingResponseSchema,
  saveSpeakerBindingDraftResponseSchema,
  sourceBindingSummaryListResponseSchema,
  sourceSpeakerListResponseSchema,
  workspaceRoleListResponseSchema,
  workspaceRoleResponseSchema,
  type ConfirmSpeakerBindingResponse,
  type CreateWorkspaceRoleRequest,
  type SaveSpeakerBindingDraftRequest,
  type SaveSpeakerBindingDraftResponse,
  type SourceBindingSummary,
  type SourceSpeaker,
  type SpeakerBindingDraft,
  type SpeakerRoleBinding,
  type UpdateWorkspaceRoleRequest,
  type WorkspaceRoleResponse,
  type WorkspaceRole
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface RoleBindingApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export interface RoleBindingReadyState {
  status: "ready";
  selectedSourceDocumentId?: string;
  sources: SourceBindingSummary[];
  roles: WorkspaceRole[];
  sourceSpeakers: SourceSpeaker[];
  bindings: SpeakerRoleBinding[];
  bindingDrafts: SpeakerBindingDraft[];
}

export type RoleBindingViewState = { status: "loading" } | RoleBindingReadyState | RoleBindingApiErrorState;

export type ConfirmSpeakerBindingResult = ConfirmSpeakerBindingResponse | RoleBindingApiErrorState;
export type CreateWorkspaceRoleResult = WorkspaceRoleResponse | RoleBindingApiErrorState;
export type SaveSpeakerBindingDraftResult = SaveSpeakerBindingDraftResponse | RoleBindingApiErrorState;
export type UpdateWorkspaceRoleResult = WorkspaceRoleResponse | RoleBindingApiErrorState;
export type DeletePendingSourceResult = DeletePendingSourceResponse | RoleBindingApiErrorState;

export interface DeletePendingSourceResponse {
  sourceDocumentId: string;
  deletedAt: string;
}

export interface RoleBindingApiClientOptions {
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
  error: RoleBindingApiErrorState;
}

type JsonRequestResult = JsonRequestSuccess | JsonRequestFailure;

// Loads source summaries, workspace roles, and the active source speaker binding state.
export async function loadRoleBindingView(
  workspaceId: string,
  requestedSourceDocumentId: string | undefined,
  options: RoleBindingApiClientOptions = {}
): Promise<RoleBindingViewState> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Select a workspace before binding source speakers."
    };
  }

  const [sourcesResult, rolesResult] = await Promise.all([
    requestJson("GET", `/api/workspaces/${encodeURIComponent(normalizedWorkspaceId)}/sources`, undefined, options),
    requestJson("GET", `/api/workspaces/${encodeURIComponent(normalizedWorkspaceId)}/roles`, undefined, options)
  ]);
  if (!sourcesResult.ok) {
    return sourcesResult.error;
  }
  if (!rolesResult.ok) {
    return rolesResult.error;
  }

  try {
    const sources = sourceBindingSummaryListResponseSchema.parse(sourcesResult.body).sources;
    const roles = workspaceRoleListResponseSchema.parse(rolesResult.body).roles;
    const selectedSourceDocumentId = selectSourceDocumentId(sources, requestedSourceDocumentId);
    if (selectedSourceDocumentId === undefined) {
      return { status: "ready", sources, roles, sourceSpeakers: [], bindings: [], bindingDrafts: [] };
    }

    return loadActiveSourceBindingView(normalizedWorkspaceId, selectedSourceDocumentId, sources, roles, options);
  } catch (error) {
    return responseParseError(error);
  }
}

// Creates one workspace person (target or context) through the Product API.
export async function createWorkspaceRole(
  workspaceId: string,
  request: CreateWorkspaceRoleRequest,
  options: RoleBindingApiClientOptions = {}
): Promise<CreateWorkspaceRoleResult> {
  const result = await requestJson("POST", `/api/workspaces/${encodeURIComponent(workspaceId)}/roles`, request, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return workspaceRoleResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Updates one target or context role through the Product API.
export async function updateWorkspaceRole(
  workspaceId: string,
  roleId: string,
  request: UpdateWorkspaceRoleRequest,
  options: RoleBindingApiClientOptions = {}
): Promise<UpdateWorkspaceRoleResult> {
  const result = await requestJson("PATCH", `/api/workspaces/${encodeURIComponent(workspaceId)}/roles/${encodeURIComponent(roleId)}`, request, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return workspaceRoleResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Deletes one pending unbound source through the Product API.
export async function deletePendingSource(
  workspaceId: string,
  sourceDocumentId: string,
  options: RoleBindingApiClientOptions = {}
): Promise<DeletePendingSourceResult> {
  const result = await requestJson(
    "DELETE",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}`,
    undefined,
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return parseDeletePendingSourceResponse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Saves one speaker's binding draft through the Product API without creating effective bindings.
export async function saveSpeakerBindingDraft(
  workspaceId: string,
  sourceDocumentId: string,
  sourceSpeakerId: string,
  request: SaveSpeakerBindingDraftRequest,
  options: RoleBindingApiClientOptions = {}
): Promise<SaveSpeakerBindingDraftResult> {
  const result = await requestJson(
    "PUT",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}/speakers/${encodeURIComponent(sourceSpeakerId)}/binding-draft`,
    request,
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return saveSpeakerBindingDraftResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Commits every saved speaker binding draft for one source through the Product API.
export async function confirmSpeakerBinding(
  workspaceId: string,
  sourceDocumentId: string,
  options: RoleBindingApiClientOptions = {}
): Promise<ConfirmSpeakerBindingResult> {
  const result = await requestJson(
    "POST",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}/speaker-bindings`,
    {},
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return confirmSpeakerBindingResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Selects a valid requested source id or falls back to the latest pending source returned by the API.
export function selectSourceDocumentId(
  sources: readonly SourceBindingSummary[],
  requestedSourceDocumentId: string | undefined
): string | undefined {
  if (requestedSourceDocumentId !== undefined && sources.some((source) => source.sourceDocumentId === requestedSourceDocumentId)) {
    return requestedSourceDocumentId;
  }

  return sources.find((source) => source.bindingStatus === "pending")?.sourceDocumentId ?? sources[0]?.sourceDocumentId;
}

// Finds the confirmed binding for a source speaker.
export function findConfirmedBinding(
  bindings: readonly SpeakerRoleBinding[],
  sourceSpeakerId: string
): SpeakerRoleBinding | undefined {
  return bindings.find((binding) => binding.sourceSpeakerId === sourceSpeakerId && binding.status === "confirmed");
}

// Counts target and context workspace roles for compact registry summaries.
export function countRolesByProfileClass(roles: readonly WorkspaceRole[]): Record<WorkspaceRole["profileClass"], number> {
  return roles.reduce(
    (counts, role) => {
      counts[role.profileClass] += 1;
      return counts;
    },
    { target: 0, context: 0 }
  );
}

// Loads source speaker and binding rows for the selected source document.
async function loadActiveSourceBindingView(
  workspaceId: string,
  selectedSourceDocumentId: string,
  sources: SourceBindingSummary[],
  roles: WorkspaceRole[],
  options: RoleBindingApiClientOptions
): Promise<RoleBindingViewState> {
  const speakersResult = await requestJson(
    "GET",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(selectedSourceDocumentId)}/speakers`,
    undefined,
    options
  );
  if (!speakersResult.ok) {
    return speakersResult.error;
  }

  try {
    const speakerResponse = sourceSpeakerListResponseSchema.parse(speakersResult.body);
    return {
      status: "ready",
      selectedSourceDocumentId,
      sources,
      roles,
      sourceSpeakers: speakerResponse.sourceSpeakers,
      bindings: speakerResponse.bindings,
      bindingDrafts: speakerResponse.bindingDrafts
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
  path: string,
  payload: unknown,
  options: RoleBindingApiClientOptions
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
        message: error instanceof Error ? error.message : "Role Registry API is unavailable."
      }
    };
  }
}

// Parses the pending source deletion response without trusting arbitrary JSON.
function parseDeletePendingSourceResponse(body: unknown): DeletePendingSourceResponse {
  if (typeof body !== "object" || body === null) {
    throw new Error("Delete source response must be an object.");
  }

  const candidate = body as { sourceDocumentId?: unknown; deletedAt?: unknown };
  if (typeof candidate.sourceDocumentId !== "string" || typeof candidate.deletedAt !== "string") {
    throw new Error("Delete source response is missing sourceDocumentId or deletedAt.");
  }

  return {
    sourceDocumentId: candidate.sourceDocumentId,
    deletedAt: candidate.deletedAt
  };
}

// Reads response JSON while tolerating empty or malformed error bodies.
async function readResponseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// Converts a Product API error envelope into a displayable role binding error.
function apiErrorFromResponse(statusCode: number, body: unknown): RoleBindingApiErrorState {
  const envelope = body as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "ROLE_BINDING_API_ERROR";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : `Role Registry API returned ${statusCode}.`;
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
function responseParseError(error: unknown): RoleBindingApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Role Registry API returned an unexpected response."
  };
}
