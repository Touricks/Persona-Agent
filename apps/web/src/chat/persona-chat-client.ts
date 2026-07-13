// Browser-side Persona Chat API client for active-profile session starts.
import {
  agentChatTranscriptImportResultSchema,
  personaChatMessageListResponseSchema,
  personaChatMessageContextResponseSchema,
  personaChatResponseStatusSchema,
  personaChatSessionDetailResponseSchema,
  personaChatSessionListResponseSchema,
  sendPersonaChatMessageResponseSchema,
  startPersonaChatSessionResponseSchema,
  workspaceRoleListResponseSchema,
  type AgentChatTranscriptImportResult,
  type PersonaChatMessageListResponse,
  type PersonaChatMessageContextResponse,
  type PersonaChatResponseStatus,
  type PersonaChatSessionDetailResponse,
  type PersonaChatSessionListResponse,
  type SendPersonaChatMessageResponse,
  type SourceRetentionPolicy,
  type StartPersonaChatSessionResponse,
  type WorkspaceRole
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
export type ListPersonaChatSessionsResult = PersonaChatSessionListResponse | PersonaChatApiErrorState;
export type GetPersonaChatSessionDetailResult = PersonaChatSessionDetailResponse | PersonaChatApiErrorState;
export type ListPersonaChatMessagesResult = PersonaChatMessageListResponse | PersonaChatApiErrorState;
export type SendPersonaChatMessageResult = SendPersonaChatMessageResponse | PersonaChatApiErrorState;
export type GetPersonaChatResponseStatusResult = PersonaChatResponseStatus | PersonaChatApiErrorState;
export type GetPersonaChatMessageContextResult = PersonaChatMessageContextResponse | PersonaChatApiErrorState;
export type ImportPersonaChatTranscriptResult = AgentChatTranscriptImportResult | PersonaChatApiErrorState;
export type ListWorkspaceRolesForChatResult = { roles: WorkspaceRole[] } | PersonaChatApiErrorState;

export interface PersonaChatApiClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
}

export interface StartPersonaChatSessionParams {
  // E6 (ADR-003 A1): session identity chosen via the zero-free-text role-registry dialog. self lets the
  // user speak as themselves (backend binds the workspace user_self role); roleplay makes the user play
  // an existing role and REQUIRES counterpartRoleId (backend rejects with ROLEPLAY_COUNTERPART_REQUIRED).
  counterpartRoleId?: string;
  defaultCommitId?: string;
  interlocutorMode?: "self" | "roleplay";
  targetRoleId: string;
}

export interface SendPersonaChatMessageParams {
  messageText: string;
}

export interface ImportPersonaChatTranscriptParams {
  allowedUpdateOwnerRoleId: string;
  modelRef?: string;
  policyVersion: string;
  promptVersion: string;
  retentionPolicy?: SourceRetentionPolicy;
  sessionId: string;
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

// Lists durable Persona Chat sessions for one workspace.
export async function listPersonaChatSessions(
  workspaceId: string,
  options: PersonaChatApiClientOptions = {}
): Promise<ListPersonaChatSessionsResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0) {
    return clientValidationError("Select a workspace before opening Persona Chat.");
  }

  const result = await requestJson("GET", buildPersonaChatSessionPath(normalizedWorkspaceId), undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return personaChatSessionListResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Lists workspace roles for data-backed chat import owner selection.
export async function listWorkspaceRolesForChat(
  workspaceId: string,
  options: PersonaChatApiClientOptions = {}
): Promise<ListWorkspaceRolesForChatResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  if (normalizedWorkspaceId.length === 0) {
    return clientValidationError("Select a workspace before importing Persona Chat.");
  }

  const result = await requestJson("GET", buildWorkspaceRolesPath(normalizedWorkspaceId), undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return workspaceRoleListResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Reads one Persona Chat session detail.
export async function getPersonaChatSessionDetail(
  workspaceId: string,
  sessionId: string,
  options: PersonaChatApiClientOptions = {}
): Promise<GetPersonaChatSessionDetailResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedSessionId = sessionId.trim();
  if (normalizedWorkspaceId.length === 0 || normalizedSessionId.length === 0) {
    return clientValidationError("Select a workspace and conversation before opening Persona Chat.");
  }

  const result = await requestJson("GET", buildPersonaChatSessionDetailPath(normalizedWorkspaceId, normalizedSessionId), undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return personaChatSessionDetailResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Lists persisted messages for one Persona Chat session.
export async function listPersonaChatMessages(
  workspaceId: string,
  sessionId: string,
  options: PersonaChatApiClientOptions = {}
): Promise<ListPersonaChatMessagesResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedSessionId = sessionId.trim();
  if (normalizedWorkspaceId.length === 0 || normalizedSessionId.length === 0) {
    return clientValidationError("Select a workspace and conversation before loading messages.");
  }

  const result = await requestJson("GET", buildPersonaChatMessagesPath(normalizedWorkspaceId, normalizedSessionId), undefined, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return personaChatMessageListResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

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
    ...(params.defaultCommitId === undefined ? {} : { defaultCommitId: params.defaultCommitId }),
    ...(params.interlocutorMode === undefined ? {} : { interlocutorMode: params.interlocutorMode }),
    ...(params.counterpartRoleId === undefined ? {} : { counterpartRoleId: params.counterpartRoleId })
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

// Sends one user-authored message to a durable Persona Chat session.
export async function sendPersonaChatMessage(
  workspaceId: string,
  sessionId: string,
  params: SendPersonaChatMessageParams,
  options: PersonaChatApiClientOptions = {}
): Promise<SendPersonaChatMessageResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedSessionId = sessionId.trim();
  if (normalizedWorkspaceId.length === 0 || normalizedSessionId.length === 0 || params.messageText.trim().length === 0) {
    return clientValidationError("Type a message before sending.");
  }

  const result = await requestJson(
    "POST",
    buildPersonaChatMessagesPath(normalizedWorkspaceId, normalizedSessionId),
    { messageText: params.messageText },
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return sendPersonaChatMessageResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Reads response-generation status for one user message.
export async function getPersonaChatResponseStatus(
  workspaceId: string,
  sessionId: string,
  userMessageId: string,
  options: PersonaChatApiClientOptions = {}
): Promise<GetPersonaChatResponseStatusResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedSessionId = sessionId.trim();
  const normalizedUserMessageId = userMessageId.trim();
  if (normalizedWorkspaceId.length === 0 || normalizedSessionId.length === 0 || normalizedUserMessageId.length === 0) {
    return clientValidationError("Select a workspace, conversation, and message before reading response status.");
  }

  const result = await requestJson(
    "GET",
    buildPersonaChatResponseStatusPath(normalizedWorkspaceId, normalizedSessionId, normalizedUserMessageId),
    undefined,
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return personaChatResponseStatusSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Loads the narrow business context for one user message. It supersedes the page's former dependency
// on the legacy Trace Console detail and never returns provider/model input or output.
export async function getPersonaChatMessageContext(
  workspaceId: string,
  sessionId: string,
  userMessageId: string,
  options: PersonaChatApiClientOptions = {}
): Promise<GetPersonaChatMessageContextResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedSessionId = sessionId.trim();
  const normalizedUserMessageId = userMessageId.trim();
  if (normalizedWorkspaceId.length === 0 || normalizedSessionId.length === 0 || normalizedUserMessageId.length === 0) {
    return clientValidationError("Select a workspace, conversation, and message before reading chat context.");
  }
  const result = await requestJson(
    "GET",
    buildPersonaChatMessageContextPath(normalizedWorkspaceId, normalizedSessionId, normalizedUserMessageId),
    undefined,
    options
  );
  if (!result.ok) {
    return result.error;
  }
  try {
    return personaChatMessageContextResponseSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Imports one explicit chat transcript into the source/Profile Build workflow.
export async function importPersonaChatTranscript(
  workspaceId: string,
  params: ImportPersonaChatTranscriptParams,
  options: PersonaChatApiClientOptions = {}
): Promise<ImportPersonaChatTranscriptResult> {
  const normalizedWorkspaceId = workspaceId.trim();
  const normalizedSessionId = params.sessionId.trim();
  const normalizedOwnerRoleId = params.allowedUpdateOwnerRoleId.trim();
  if (normalizedWorkspaceId.length === 0 || normalizedSessionId.length === 0 || normalizedOwnerRoleId.length === 0) {
    return clientValidationError("Select a workspace, conversation, and memory owner before importing Persona Chat.");
  }

  const payload = {
    sessionId: normalizedSessionId,
    allowedUpdateOwnerRoleId: normalizedOwnerRoleId,
    policyVersion: params.policyVersion,
    promptVersion: params.promptVersion,
    ...(params.retentionPolicy === undefined ? {} : { retentionPolicy: params.retentionPolicy }),
    ...(params.modelRef === undefined ? {} : { modelRef: params.modelRef })
  };
  const result = await requestJson("POST", buildChatTranscriptImportPath(normalizedWorkspaceId), payload, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return agentChatTranscriptImportResultSchema.parse(result.body);
  } catch (error) {
    return responseParseError(error);
  }
}

// Builds the same-origin Persona Chat session start path.
export function buildPersonaChatSessionPath(workspaceId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/persona-chat/sessions`;
}

// Builds the same-origin workspace role list path used by chat import owner selection.
export function buildWorkspaceRolesPath(workspaceId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/roles`;
}

// Builds the same-origin explicit chat transcript import path.
export function buildChatTranscriptImportPath(workspaceId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/chat-transcript-imports`;
}

// Builds the same-origin Persona Chat session detail path.
export function buildPersonaChatSessionDetailPath(workspaceId: string, sessionId: string): string {
  return `${buildPersonaChatSessionPath(workspaceId)}/${encodeURIComponent(sessionId)}`;
}

// Builds the same-origin Persona Chat message list/send path.
export function buildPersonaChatMessagesPath(workspaceId: string, sessionId: string): string {
  return `${buildPersonaChatSessionDetailPath(workspaceId, sessionId)}/messages`;
}

// Builds the same-origin Persona Chat response-status path.
export function buildPersonaChatResponseStatusPath(workspaceId: string, sessionId: string, userMessageId: string): string {
  return `${buildPersonaChatMessagesPath(workspaceId, sessionId)}/${encodeURIComponent(userMessageId)}/response-status`;
}

export function buildPersonaChatMessageContextPath(workspaceId: string, sessionId: string, userMessageId: string): string {
  return `${buildPersonaChatMessagesPath(workspaceId, sessionId)}/${encodeURIComponent(userMessageId)}/context`;
}

export type ChatResponsePollDecision =
  | { action: "reschedule" }
  | { action: "stop" }
  | { action: "apply_failed"; responseStatus: PersonaChatResponseStatus }
  | { action: "reload_conversation" };

// True while a persona reply is still being generated for a user message.
export function shouldPollPersonaChatResponse(status: PersonaChatResponseStatus["status"]): boolean {
  return status === "pending";
}

// Maps one polled response-status result onto the next reply-polling action.
export function decideChatResponsePollAction(result: GetPersonaChatResponseStatusResult): ChatResponsePollDecision {
  if (result.status === "error") {
    return { action: "stop" };
  }
  if (shouldPollPersonaChatResponse(result.status)) {
    return { action: "reschedule" };
  }
  if (result.status === "failed") {
    return { action: "apply_failed", responseStatus: result };
  }

  return { action: "reload_conversation" };
}

// Sends one JSON request to the configured API surface.
async function requestJson(
  method: "GET" | "POST",
  path: string,
  payload: unknown | undefined,
  options: PersonaChatApiClientOptions
): Promise<JsonRequestResult> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();
  const init: RequestInit = { method };
  if (payload !== undefined) {
    init.headers = { "content-type": "application/json" };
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
        message: error instanceof Error ? error.message : "Persona Chat API is unavailable."
      }
    };
  }
}

// Builds a client-side validation error without making a network request.
function clientValidationError(message: string): PersonaChatApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_VALIDATION_ERROR",
    message
  };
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
