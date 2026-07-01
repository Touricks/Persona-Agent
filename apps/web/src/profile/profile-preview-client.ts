// Browser-side Profile Preview API client for active PersonaDocument dashboards.
import {
  profilePreviewResponseSchema,
  restorePersonaHeadResultSchema,
  type ProfilePreviewResponse,
  type RestorePersonaHeadRequest,
  type RestorePersonaHeadResult
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface ProfilePreviewApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export type ProfilePreviewViewState =
  | { status: "loading" }
  | { status: "ready"; preview: ProfilePreviewResponse }
  | ProfilePreviewApiErrorState;
export type RestoreProfilePreviewHeadResult = RestorePersonaHeadResult | ProfilePreviewApiErrorState;

export interface ProfilePreviewApiClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
}

export interface LoadProfilePreviewParams {
  commitId?: string;
  targetRoleId?: string;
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
  error: ProfilePreviewApiErrorState;
}

type JsonRequestResult = JsonRequestSuccess | JsonRequestFailure;

// Loads the Profile Preview dashboard state for a workspace target role.
export async function loadProfilePreview(
  workspaceId: string,
  params: LoadProfilePreviewParams = {},
  options: ProfilePreviewApiClientOptions = {}
): Promise<ProfilePreviewViewState> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Select a workspace before opening Profile Preview."
    };
  }

  const result = await requestJson("GET", buildProfilePreviewPath(normalizedWorkspaceId, params), undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return {
      status: "ready",
      preview: profilePreviewResponseSchema.parse(result.body)
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Restores the active Persona head to an existing version through the Product API.
export async function restoreProfilePreviewHead(
  workspaceId: string,
  request: RestorePersonaHeadRequest,
  options: ProfilePreviewApiClientOptions = {}
): Promise<RestoreProfilePreviewHeadResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Select a workspace before restoring a Persona version."
    };
  }

  const result = await requestJson("POST", buildRestorePersonaHeadPath(normalizedWorkspaceId), request, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return restorePersonaHeadResultSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Builds the same-origin Profile Preview path with optional selector query parameters.
export function buildProfilePreviewPath(workspaceId: string, params: LoadProfilePreviewParams = {}): string {
  const searchParams = new URLSearchParams();
  if (params.targetRoleId !== undefined && params.targetRoleId.length > 0) {
    searchParams.set("targetRoleId", params.targetRoleId);
  }
  if (params.commitId !== undefined && params.commitId.length > 0) {
    searchParams.set("commitId", params.commitId);
  }

  const query = searchParams.toString();
  const path = `/api/workspaces/${encodeURIComponent(workspaceId)}/profile-preview`;

  return query.length === 0 ? path : `${path}?${query}`;
}

// Builds the same-origin Persona head restore path.
export function buildRestorePersonaHeadPath(workspaceId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/profile-preview/restore-head`;
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "GET" | "POST",
  path: string,
  requestBody: unknown | undefined,
  options: ProfilePreviewApiClientOptions
): Promise<JsonRequestResult> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();

  try {
    const response = await fetcher(buildWebApiUrl(path, apiBaseUrl), {
      method,
      headers: {
        "content-type": "application/json"
      },
      ...(requestBody === undefined ? {} : { body: JSON.stringify(requestBody) })
    });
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
        message: error instanceof Error ? error.message : "Profile Preview API is unavailable."
      }
    };
  }
}

// Reads response JSON while tolerating empty or malformed error bodies.
async function readResponseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) {
    return {};
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { error: { message: text } };
  }
}

// Converts a non-2xx API envelope into a client error state.
function apiErrorFromResponse(statusCode: number, body: unknown): ProfilePreviewApiErrorState {
  const envelope = body as ApiErrorEnvelope;
  const issues = Array.isArray(envelope.error?.issues)
    ? envelope.error.issues
        .map((issue) => parseIssue(issue))
        .filter((issue): issue is { path: string; message: string } => issue !== undefined)
    : undefined;

  return {
    status: "error",
    errorCode: typeof envelope.error?.code === "string" ? envelope.error.code : `HTTP_${statusCode}`,
    message: typeof envelope.error?.message === "string" ? envelope.error.message : "Profile Preview API request failed.",
    statusCode,
    ...(issues === undefined ? {} : { issues })
  };
}

// Normalizes one validation issue from the API envelope.
function parseIssue(issue: unknown): { path: string; message: string } | undefined {
  if (issue === null || typeof issue !== "object") {
    return undefined;
  }
  const candidate = issue as { message?: unknown; path?: unknown };
  if (typeof candidate.path !== "string" || typeof candidate.message !== "string") {
    return undefined;
  }

  return { path: candidate.path, message: candidate.message };
}

// Converts schema parse failures into a client-visible error.
function responseParseError(error: unknown): ProfilePreviewApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Profile Preview response could not be parsed."
  };
}
