// Browser-side Persona Chat API client for active-profile session starts.
import {
  startPersonaChatSessionResponseSchema,
  type StartPersonaChatSessionResponse
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface PersonaChatApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export type StartPersonaChatSessionResult = StartPersonaChatSessionResponse | PersonaChatApiErrorState;

export interface PersonaChatApiClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
}

export interface StartPersonaChatSessionParams {
  defaultCommitId?: string;
  targetRoleId: string;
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
  error: PersonaChatApiErrorState;
}

type JsonRequestResult = JsonRequestSuccess | JsonRequestFailure;

// Starts a durable Persona Chat session for an active target profile.
export async function startPersonaChatSession(
  workspaceId: string,
  params: StartPersonaChatSessionParams,
  options: PersonaChatApiClientOptions = {}
): Promise<StartPersonaChatSessionResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0 || params.targetRoleId.trim().length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Select a workspace and target role before starting Persona Chat."
    };
  }

  const payload = {
    targetRoleId: params.targetRoleId,
    ...(params.defaultCommitId === undefined ? {} : { defaultCommitId: params.defaultCommitId })
  };
  const result = await requestJson("POST", buildPersonaChatSessionPath(normalizedWorkspaceId), payload, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return startPersonaChatSessionResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Builds the same-origin Persona Chat session start path.
export function buildPersonaChatSessionPath(workspaceId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions`;
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "POST",
  path: string,
  payload: unknown,
  options: PersonaChatApiClientOptions
): Promise<JsonRequestResult> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();

  try {
    const response = await fetcher(buildWebApiUrl(path, apiBaseUrl), {
      method,
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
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
        message: error instanceof Error ? error.message : "Persona Chat API is unavailable."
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
function apiErrorFromResponse(statusCode: number, body: unknown): PersonaChatApiErrorState {
  const envelope = body as ApiErrorEnvelope;
  const issues = Array.isArray(envelope.error?.issues)
    ? envelope.error.issues
        .map((issue) => parseIssue(issue))
        .filter((issue): issue is { path: string; message: string } => issue !== undefined)
    : undefined;

  return {
    status: "error",
    errorCode: typeof envelope.error?.code === "string" ? envelope.error.code : `HTTP_${statusCode}`,
    message: typeof envelope.error?.message === "string" ? envelope.error.message : "Persona Chat API request failed.",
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
function responseParseError(error: unknown): PersonaChatApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Persona Chat response could not be parsed."
  };
}
