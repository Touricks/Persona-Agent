// Browser-side Role Registry API client for source speaker binding.
import {
  confirmSpeakerBindingResponseSchema,
  sourceBindingSummaryListResponseSchema,
  sourceSpeakerListResponseSchema,
  workspaceRoleListResponseSchema,
  type ConfirmSpeakerBindingRequest,
  type ConfirmSpeakerBindingResponse,
  type SourceBindingSummary,
  type SourceSpeaker,
  type SpeakerRoleBinding,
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
}

export type RoleBindingViewState = { status: "loading" } | RoleBindingReadyState | RoleBindingApiErrorState;

export type ConfirmSpeakerBindingResult = ConfirmSpeakerBindingResponse | RoleBindingApiErrorState;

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
      return { status: "ready", sources, roles, sourceSpeakers: [], bindings: [] };
    }

    return loadActiveSourceBindingView(normalizedWorkspaceId, selectedSourceDocumentId, sources, roles, options);
  } catch (error) {
    return responseParseError(error);
  }
}

// Confirms one source speaker binding action through the Product API.
export async function confirmSpeakerBinding(
  workspaceId: string,
  sourceDocumentId: string,
  request: ConfirmSpeakerBindingRequest,
  options: RoleBindingApiClientOptions = {}
): Promise<ConfirmSpeakerBindingResult> {
  const result = await requestJson(
    "POST",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/sources/${encodeURIComponent(sourceDocumentId)}/speaker-bindings`,
    request,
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

// Selects a valid requested source id or falls back to the latest source returned by the API.
export function selectSourceDocumentId(
  sources: readonly SourceBindingSummary[],
  requestedSourceDocumentId: string | undefined
): string | undefined {
  if (requestedSourceDocumentId !== undefined && sources.some((source) => source.sourceDocumentId === requestedSourceDocumentId)) {
    return requestedSourceDocumentId;
  }

  return sources[0]?.sourceDocumentId;
}

// Finds the confirmed binding for a source speaker.
export function findConfirmedBinding(
  bindings: readonly SpeakerRoleBinding[],
  sourceSpeakerId: string
): SpeakerRoleBinding | undefined {
  return bindings.find((binding) => binding.sourceSpeakerId === sourceSpeakerId && binding.status === "confirmed");
}

// Counts target, context, and other workspace roles for compact registry summaries.
export function countRolesByProfileClass(roles: readonly WorkspaceRole[]): Record<WorkspaceRole["profileClass"], number> {
  return roles.reduce(
    (counts, role) => {
      counts[role.profileClass] += 1;
      return counts;
    },
    { target: 0, context: 0, other: 0 }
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
      bindings: speakerResponse.bindings
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "GET" | "POST",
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
