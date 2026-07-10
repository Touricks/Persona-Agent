// Trace Console fetch client for contract-validated read-only workspace views.
import {
  personaChatModelCallListResponseSchema,
  personaChatModelCallPayloadResponseSchema,
  traceConsoleChatDetailResponseSchema,
  traceConsoleOverviewResponseSchema,
  traceConsoleProfileBuildExplainabilityResponseSchema,
  type PersonaChatModelCallListResponse,
  type PersonaChatModelCallPayloadResponse,
  type TraceConsoleChatDetailResponse,
  type TraceConsoleOverviewResponse,
  type TraceConsoleProfileBuildExplainabilityResponse
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface TraceConsoleReadyState {
  status: "ready";
  data: TraceConsoleOverviewResponse;
}

export interface TraceConsoleUnavailableState {
  status: "unavailable";
  workspaceId: string;
  message: string;
  statusCode?: number;
}

export type TraceConsoleOverviewState = TraceConsoleReadyState | TraceConsoleUnavailableState;

export interface TraceConsoleChatDetailReadyState {
  status: "ready";
  data: TraceConsoleChatDetailResponse;
}

export type TraceConsoleChatDetailState = TraceConsoleChatDetailReadyState | TraceConsoleUnavailableState;

export interface TraceConsoleProfileBuildDetailReadyState {
  status: "ready";
  data: TraceConsoleProfileBuildExplainabilityResponse;
}

export type TraceConsoleProfileBuildDetailState = TraceConsoleProfileBuildDetailReadyState | TraceConsoleUnavailableState;

export interface TraceConsoleModelCallListReadyState {
  status: "ready";
  data: PersonaChatModelCallListResponse;
}

export type TraceConsoleModelCallListState = TraceConsoleModelCallListReadyState | TraceConsoleUnavailableState;

export interface TraceConsoleModelCallPayloadReadyState {
  status: "ready";
  data: PersonaChatModelCallPayloadResponse;
}

export type TraceConsoleModelCallPayloadState = TraceConsoleModelCallPayloadReadyState | TraceConsoleUnavailableState;

export interface TraceConsoleClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
  requestHeaders?: Record<string, string>;
}

// Fetches a workspace Trace Console overview through the same-origin API by default.
export async function getTraceConsoleOverview(
  workspaceId: string,
  options: TraceConsoleClientOptions & { limit?: number } = {}
): Promise<TraceConsoleOverviewState> {
  const path =
    options.limit === undefined
      ? buildTraceConsoleOverviewPath(workspaceId)
      : `${buildTraceConsoleOverviewPath(workspaceId)}?limit=${encodeURIComponent(String(options.limit))}`;
  const result = await requestTraceJson(path, workspaceId, options);
  if (result.status === "unavailable") {
    return result;
  }

  try {
    return {
      status: "ready",
      data: traceConsoleOverviewResponseSchema.parse(result.body)
    };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console response could not be parsed."
    };
  }
}

// Fetches a session-level Persona Chat trace detail.
export async function getTraceConsoleChatSessionDetail(
  workspaceId: string,
  sessionId: string,
  options: TraceConsoleClientOptions = {}
): Promise<TraceConsoleChatDetailState> {
  return getTraceConsoleChatDetail(buildTraceConsoleChatSessionPath(workspaceId, sessionId), workspaceId, options);
}

// Fetches a message-level Persona Chat trace detail.
export async function getTraceConsoleChatMessageDetail(
  workspaceId: string,
  sessionId: string,
  userMessageId: string,
  options: TraceConsoleClientOptions = {}
): Promise<TraceConsoleChatDetailState> {
  return getTraceConsoleChatDetail(buildTraceConsoleChatMessagePath(workspaceId, sessionId, userMessageId), workspaceId, options);
}

// Fetches a Profile Build trace detail response with UI explainability fields.
export async function getTraceConsoleProfileBuildDetail(
  workspaceId: string,
  profileBuildRunId: string,
  options: TraceConsoleClientOptions = {}
): Promise<TraceConsoleProfileBuildDetailState> {
  const result = await requestTraceJson(buildTraceConsoleProfileBuildPath(workspaceId, profileBuildRunId), workspaceId, options);
  if (result.status === "unavailable") {
    return result;
  }

  try {
    return {
      status: "ready",
      data: traceConsoleProfileBuildExplainabilityResponseSchema.parse(result.body)
    };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console profile-build detail response could not be parsed."
    };
  }
}

// Fetches the 087-A provider model-call references for one Persona Chat user message (client-side lazy
// list; the payload blobs load on demand via getTraceConsoleChatModelCallPayload).
export async function getTraceConsoleChatModelCalls(
  workspaceId: string,
  sessionId: string,
  userMessageId: string,
  options: TraceConsoleClientOptions = {}
): Promise<TraceConsoleModelCallListState> {
  const result = await requestTraceJson(buildTraceConsoleChatModelCallsPath(workspaceId, sessionId, userMessageId), workspaceId, options);
  if (result.status === "unavailable") {
    return result;
  }

  try {
    return {
      status: "ready",
      data: personaChatModelCallListResponseSchema.parse(result.body)
    };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console model-call list response could not be parsed."
    };
  }
}

// Fetches one model-call reference plus its redacted request/response payload blob (lazy, on expand).
export async function getTraceConsoleChatModelCallPayload(
  workspaceId: string,
  sessionId: string,
  userMessageId: string,
  modelCallId: string,
  options: TraceConsoleClientOptions = {}
): Promise<TraceConsoleModelCallPayloadState> {
  const result = await requestTraceJson(
    buildTraceConsoleChatModelCallPayloadPath(workspaceId, sessionId, userMessageId, modelCallId),
    workspaceId,
    options
  );
  if (result.status === "unavailable") {
    return result;
  }

  try {
    return {
      status: "ready",
      data: personaChatModelCallPayloadResponseSchema.parse(result.body)
    };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console model-call payload response could not be parsed."
    };
  }
}

// Builds the same-origin Trace Console overview path.
export function buildTraceConsoleOverviewPath(workspaceId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/trace`;
}

// Builds the same-origin Persona Chat model-call list path for one user message.
export function buildTraceConsoleChatModelCallsPath(workspaceId: string, sessionId: string, userMessageId: string): string {
  return `${buildTraceConsoleChatMessagePath(workspaceId, sessionId, userMessageId)}/model-calls`;
}

// Builds the same-origin Persona Chat model-call payload path for one reference.
export function buildTraceConsoleChatModelCallPayloadPath(
  workspaceId: string,
  sessionId: string,
  userMessageId: string,
  modelCallId: string
): string {
  return `${buildTraceConsoleChatModelCallsPath(workspaceId, sessionId, userMessageId)}/${encodeURIComponent(modelCallId)}/payload`;
}

// Builds the same-origin Persona Chat session trace path.
export function buildTraceConsoleChatSessionPath(workspaceId: string, sessionId: string): string {
  return `${buildTraceConsoleOverviewPath(workspaceId)}/chat/${encodeURIComponent(sessionId)}`;
}

// Builds the same-origin Persona Chat message trace path.
export function buildTraceConsoleChatMessagePath(workspaceId: string, sessionId: string, userMessageId: string): string {
  return `${buildTraceConsoleChatSessionPath(workspaceId, sessionId)}/${encodeURIComponent(userMessageId)}`;
}

// Builds the same-origin Profile Build trace detail path.
export function buildTraceConsoleProfileBuildPath(workspaceId: string, profileBuildRunId: string): string {
  return `${buildTraceConsoleOverviewPath(workspaceId)}/profile-build/${encodeURIComponent(profileBuildRunId)}`;
}

interface TraceJsonReadyState {
  status: "ready";
  body: unknown;
}

type TraceJsonState = TraceJsonReadyState | TraceConsoleUnavailableState;

// Fetches and parses one Trace Console JSON response.
async function requestTraceJson(path: string, workspaceId: string, options: TraceConsoleClientOptions): Promise<TraceJsonState> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();

  try {
    const response = await fetcher(buildWebApiUrl(path, apiBaseUrl), {
      cache: "no-store",
      ...(options.requestHeaders === undefined || Object.keys(options.requestHeaders).length === 0 ? {} : { headers: options.requestHeaders })
    });
    const body = await readTraceResponseJson(response);
    if (!response.ok) {
      const envelope = body as { error?: { message?: unknown } };

      return {
        status: "unavailable",
        workspaceId,
        message: typeof envelope.error?.message === "string" ? envelope.error.message : `Trace Console API returned ${response.status}.`,
        statusCode: response.status
      };
    }

    return { status: "ready", body };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console API is unavailable."
    };
  }
}

// Fetches and parses a chat Trace Console detail response.
async function getTraceConsoleChatDetail(
  path: string,
  workspaceId: string,
  options: TraceConsoleClientOptions
): Promise<TraceConsoleChatDetailState> {
  const result = await requestTraceJson(path, workspaceId, options);
  if (result.status === "unavailable") {
    return result;
  }

  try {
    return {
      status: "ready",
      data: traceConsoleChatDetailResponseSchema.parse(result.body)
    };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console chat detail response could not be parsed."
    };
  }
}

// Reads JSON while preserving malformed upstream bodies as visible errors.
async function readTraceResponseJson(response: Response): Promise<unknown> {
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
