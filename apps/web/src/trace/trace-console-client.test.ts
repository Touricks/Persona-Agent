// Trace Console client tests for Product API routing.
import { afterEach, expect, test, vi } from "vitest";
import type { TraceConsoleOverviewResponse } from "@persona-memory/contracts";
import { getTraceConsoleOverview } from "./trace-console-client";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("trace console client defaults to the Fastify Product API port", async () => {
  const originalServerBaseUrl = process.env.PERSONA_MEMORY_API_BASE_URL;
  const originalPublicBaseUrl = process.env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL;
  delete process.env.PERSONA_MEMORY_API_BASE_URL;
  delete process.env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL;
  const fetcher = vi.fn(async () => jsonResponse(traceOverviewResponse()));
  vi.stubGlobal("fetch", fetcher);

  try {
    const state = await getTraceConsoleOverview("workspace_web_test");

    expect(fetcher).toHaveBeenCalledWith("http://127.0.0.1:8787/api/workspaces/workspace_web_test/trace", { cache: "no-store" });
    expect(state.status).toBe("ready");
  } finally {
    restoreEnv("PERSONA_MEMORY_API_BASE_URL", originalServerBaseUrl);
    restoreEnv("NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL", originalPublicBaseUrl);
  }
});

// Builds a valid empty Trace Console overview response.
function traceOverviewResponse(): TraceConsoleOverviewResponse {
  return {
    workspaceId: "workspace_web_test",
    imports: [
      {
        sourceDocumentId: "source_web_test",
        sourceKind: "uploaded_conversation",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        speakerCount: 2,
        canonicalMessageCount: 2,
        importQualityStatus: "parsed",
        createdAt: "2026-06-30T08:00:00.000Z"
      }
    ],
    profileBuilds: [],
    chatSessions: [],
    queueOutbox: [],
    workerRuns: [],
    issues: []
  };
}

// Creates a JSON response for mocked Product API fetch calls.
function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json"
    }
  });
}

// Restores an environment variable to its previous optional value.
function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}
