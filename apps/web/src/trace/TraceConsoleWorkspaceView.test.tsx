// Trace Console overview render tests for chat detail navigation.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { TraceConsoleOverviewResponse } from "@persona-memory/contracts";
import { TraceConsoleWorkspaceView } from "./TraceConsoleWorkspaceView";

test("Trace Console overview links chat sessions to session trace detail", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleWorkspaceView workspaceId="workspace_trace_test" state={{ status: "ready", data: traceOverview() }} />
  );

  expect(html).toContain("Persona Chat");
  expect(html).toContain("Open Detail");
  expect(html).toContain("/workspaces/workspace_trace_test/trace/chat/chat_session_1");
});

// Builds a minimal overview fixture with one chat session.
function traceOverview(): TraceConsoleOverviewResponse {
  return {
    workspaceId: "workspace_trace_test",
    imports: [],
    profileBuilds: [],
    chatSessions: [
      {
        sessionId: "chat_session_1",
        status: "active",
        targetRoleId: "role_target",
        messageCount: 2,
        toolCallCount: 4,
        traceCount: 1,
        updatedAt: "2026-07-01T00:00:00.000Z"
      }
    ],
    queueOutbox: [],
    workerRuns: [],
    issues: []
  };
}
