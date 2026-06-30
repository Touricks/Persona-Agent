// Trace Console fetch client for contract-validated read-only workspace views.
import {
  traceConsoleOverviewResponseSchema,
  type TraceConsoleOverviewResponse
} from "@persona-memory/contracts";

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

// Fetches a workspace Trace Console overview from the Product API.
export async function getTraceConsoleOverview(workspaceId: string): Promise<TraceConsoleOverviewState> {
  const url = buildTraceConsoleOverviewUrl(workspaceId);

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return {
        status: "unavailable",
        workspaceId,
        message: `Trace Console API returned ${response.status}.`,
        statusCode: response.status
      };
    }

    const body = await response.json();

    return {
      status: "ready",
      data: traceConsoleOverviewResponseSchema.parse(body)
    };
  } catch (error) {
    return {
      status: "unavailable",
      workspaceId,
      message: error instanceof Error ? error.message : "Trace Console API is unavailable."
    };
  }
}

// Builds the absolute Product API URL for a workspace trace overview.
function buildTraceConsoleOverviewUrl(workspaceId: string): string {
  const baseUrl = resolvePersonaMemoryApiBaseUrl();
  const path = `/api/workspaces/${encodeURIComponent(workspaceId)}/trace`;

  return new URL(path, baseUrl).toString();
}

// Resolves the Product API base URL used by server-rendered web routes.
function resolvePersonaMemoryApiBaseUrl(): string {
  const configuredBaseUrl = process.env.PERSONA_MEMORY_API_BASE_URL ?? process.env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL;

  return configuredBaseUrl ?? "http://127.0.0.1:8787";
}
