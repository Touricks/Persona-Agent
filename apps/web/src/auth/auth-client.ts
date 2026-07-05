// Browser-side Auth API client for register/login/logout/session state.
import { logoutResponseSchema, sessionResponseSchema, type LogoutResponse, type User } from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface AuthApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
}

export type AuthSessionState = { status: "loading" } | { status: "signed-in"; user: User } | { status: "signed-out" } | AuthApiErrorState;

export interface AuthApiClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
}

interface ApiErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

// Registers a new account and starts a signed-in session.
export async function registerAccount(email: string, password: string, options: AuthApiClientOptions = {}): Promise<AuthSessionState> {
  return requestSession("/api/auth/register", { email, password }, options);
}

// Signs in with existing credentials.
export async function loginAccount(email: string, password: string, options: AuthApiClientOptions = {}): Promise<AuthSessionState> {
  return requestSession("/api/auth/login", { email, password }, options);
}

// Reads the current session's signed-in user, if any.
export async function loadSession(options: AuthApiClientOptions = {}): Promise<AuthSessionState> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();

  try {
    const response = await fetcher(buildWebApiUrl("/api/auth/session", apiBaseUrl), { method: "GET" });
    const body = await readResponseJson(response);
    if (!response.ok) {
      return response.status === 401 ? { status: "signed-out" } : authErrorFromResponse(response.status, body);
    }

    return { status: "signed-in", user: sessionResponseSchema.parse(body).user };
  } catch (error) {
    return unavailableError(error);
  }
}

// Revokes the current session.
export async function logoutAccount(options: AuthApiClientOptions = {}): Promise<LogoutResponse | AuthApiErrorState> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();

  try {
    const response = await fetcher(buildWebApiUrl("/api/auth/logout", apiBaseUrl), { method: "POST" });
    const body = await readResponseJson(response);
    if (!response.ok) {
      return authErrorFromResponse(response.status, body);
    }

    return logoutResponseSchema.parse(body);
  } catch (error) {
    return unavailableError(error);
  }
}

// Sends the shared register/login request shape and parses the session response.
async function requestSession(path: string, payload: { email: string; password: string }, options: AuthApiClientOptions): Promise<AuthSessionState> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();

  try {
    const response = await fetcher(buildWebApiUrl(path, apiBaseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const body = await readResponseJson(response);
    if (!response.ok) {
      return authErrorFromResponse(response.status, body);
    }

    return { status: "signed-in", user: sessionResponseSchema.parse(body).user };
  } catch (error) {
    return unavailableError(error);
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

// Converts an Auth API error envelope into a displayable error state.
function authErrorFromResponse(statusCode: number, body: unknown): AuthApiErrorState {
  const envelope = body as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "AUTH_API_ERROR";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : `Auth API returned ${statusCode}.`;

  return { status: "error", errorCode: code, message, statusCode };
}

// Builds the UI error shown when the Auth API is unreachable or returns an unexpected shape.
function unavailableError(error: unknown): AuthApiErrorState {
  return {
    status: "error",
    errorCode: "AUTH_API_UNAVAILABLE",
    message: error instanceof Error ? error.message : "Auth API is unavailable."
  };
}
