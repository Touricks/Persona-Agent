// Browser-side Profile Build API client for starting data-backed build runs.
import {
  sourceBindingSummaryListResponseSchema,
  startProfileBuildResponseSchema,
  profileBuildRunListResponseSchema,
  profileBuildRunStatusResponseSchema,
  workspaceRoleListResponseSchema,
  type SourceBindingSummary,
  type StartProfileBuildRequest,
  type StartProfileBuildResponse,
  type ProfileBuildRunListResponse,
  type ProfileBuildRunStatusResponse,
  type WorkspaceRole
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export const defaultProfileBuildPolicyVersion = "persona-memory-v10-p0";
export const defaultProfileBuildPromptVersion = "profile-extract-section-v1";

export interface ProfileBuildApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export interface ProfileBuildReadyState {
  status: "ready";
  sources: SourceBindingSummary[];
  roles: WorkspaceRole[];
}

export type ProfileBuildViewState = { status: "loading" } | ProfileBuildReadyState | ProfileBuildApiErrorState;
export type StartProfileBuildResult = StartProfileBuildResponse | ProfileBuildApiErrorState;
export type ProfileBuildRunDetailResult = ProfileBuildRunStatusResponse | ProfileBuildApiErrorState;
export type ProfileBuildRunsResult = ProfileBuildRunListResponse | ProfileBuildApiErrorState;

export interface ProfileBuildApiClientOptions {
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
  error: ProfileBuildApiErrorState;
}

type JsonRequestResult = JsonRequestSuccess | JsonRequestFailure;

// Loads the Profile Build source and role scope from Product API read models.
export async function loadProfileBuildView(
  workspaceId: string,
  options: ProfileBuildApiClientOptions = {}
): Promise<ProfileBuildViewState> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Select a workspace before starting Profile Build."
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
    return {
      status: "ready",
      sources: sourceBindingSummaryListResponseSchema.parse(sourcesResult.body).sources,
      roles: workspaceRoleListResponseSchema.parse(rolesResult.body).roles
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Starts one queued Profile Build run through the Product API.
export async function startProfileBuild(
  workspaceId: string,
  request: StartProfileBuildRequest,
  options: ProfileBuildApiClientOptions = {}
): Promise<StartProfileBuildResult> {
  const result = await requestJson(
    "POST",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/profile-builds`,
    request,
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return startProfileBuildResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Loads one persisted Profile Build business-status read. This deliberately replaced the legacy Trace
// Console detail endpoint, so it contains no provider trace payload or audit envelope.
export async function loadProfileBuildRunDetail(
  workspaceId: string,
  profileBuildRunId: string,
  options: ProfileBuildApiClientOptions = {}
): Promise<ProfileBuildRunDetailResult> {
  const result = await requestJson(
    "GET",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/profile-builds/${encodeURIComponent(profileBuildRunId)}/status`,
    undefined,
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return profileBuildRunStatusResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Lists business Profile Build runs for mount/reconnect selection without reading the retired Trace
// Console overview.
export async function loadProfileBuildRuns(
  workspaceId: string,
  options: ProfileBuildApiClientOptions = {}
): Promise<ProfileBuildRunsResult> {
  const result = await requestJson("GET", `/api/workspaces/${encodeURIComponent(workspaceId)}/profile-builds?limit=1`, undefined, options);
  if (!result.ok) {
    return result.error;
  }
  try {
    return profileBuildRunListResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Builds the P0 Profile Build request from processed sources and target/context roles.
export function buildDefaultProfileBuildRequest(
  sources: readonly SourceBindingSummary[],
  roles: readonly WorkspaceRole[]
): StartProfileBuildRequest | undefined {
  const processedSources = selectProcessedSources(sources);
  const targetRoles = selectRolesByProfileClass(roles, "target");
  if (processedSources.length === 0 || targetRoles.length === 0) {
    return undefined;
  }

  return {
    sourceDocumentIds: processedSources.map((source) => source.sourceDocumentId),
    targetRoleIds: targetRoles.map((role) => role.id),
    contextRoleIds: selectRolesByProfileClass(roles, "context").map((role) => role.id),
    otherRoleIds: [],
    policyVersion: defaultProfileBuildPolicyVersion,
    promptVersion: defaultProfileBuildPromptVersion
  };
}

// Selects processed sources that still have extractable canonical text for Profile Build.
export function selectProcessedSources(sources: readonly SourceBindingSummary[]): SourceBindingSummary[] {
  return sources.filter((source) => source.bindingStatus === "processed" && isSourceBuildable(source));
}

// Selects processed sources that are kept only as source history and cannot be re-built.
export function selectUnavailableProcessedSources(sources: readonly SourceBindingSummary[]): SourceBindingSummary[] {
  return sources.filter((source) => source.bindingStatus === "processed" && !isSourceBuildable(source));
}

// Selects target or context roles that can enter a Profile Build scope.
export function selectRolesByProfileClass(
  roles: readonly WorkspaceRole[],
  profileClass: WorkspaceRole["profileClass"]
): WorkspaceRole[] {
  return roles.filter((role) => role.profileClass === profileClass);
}

// Checks whether a source lifecycle still permits provider-backed extraction.
function isSourceBuildable(source: SourceBindingSummary): boolean {
  return source.lifecycleStatus !== "discarded" && source.lifecycleStatus !== "failed";
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "GET" | "POST",
  path: string,
  payload: unknown,
  options: ProfileBuildApiClientOptions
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
        message: error instanceof Error ? error.message : "Profile Build API is unavailable."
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

// Converts a Product API error envelope into a displayable Profile Build error.
function apiErrorFromResponse(statusCode: number, body: unknown): ProfileBuildApiErrorState {
  const envelope = body as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "PROFILE_BUILD_API_ERROR";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : `Profile Build API returned ${statusCode}.`;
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
function responseParseError(error: unknown): ProfileBuildApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Profile Build API returned an unexpected response."
  };
}
