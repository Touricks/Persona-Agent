// Trace Console overview render tests for Observatory event navigation.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { TraceConsoleOverviewResponse } from "@persona-memory/contracts";
import { TraceConsoleWorkspaceView } from "./TraceConsoleWorkspaceView";

test("Trace Console overview renders data-backed Observatory categories and detail links", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleWorkspaceView expandListsForServerRender workspaceId="workspace_trace_test" state={{ status: "ready", data: traceOverview() }} />
  );

  expect(html).toContain('data-page-width-mode="workspace"');
  expect(html).toContain("Observatory event timeline");
  expect(html).toContain("Read-only detail drawer");
  expect(html).toContain("Import");
  expect(html).toContain("Binding");
  expect(html).toContain("Role classification");
  expect(html).toContain("Profile build");
  expect(html).toContain("Provider/tool calls");
  expect(html).toContain("Merge/version/head");
  expect(html).toContain("Chat");
  expect(html).toContain("Queue/worker");
  expect(html).toContain("Issues");
  expect(html).toContain("Open profile-build trace");
  expect(html).toContain("/workspaces/workspace_trace_test/trace/profile-build/profile_build_run_1");
  expect(html).toContain("Open chat trace");
  expect(html).toContain("/workspaces/workspace_trace_test/trace/chat/chat_session_1");
  expect(html).toContain("Persona Chat conversation");
  expect(html).toContain("Conversation");
  expect(html).not.toContain("Persona Chat session");
  expect(html).not.toContain("manual DTO");
  expect(html).not.toContain("Rerun");
  expect(html).not.toContain("Replay");
  expect(html).not.toContain("Repair");
});

// Builds a representative overview fixture with one event from each persisted group.
function traceOverview(): TraceConsoleOverviewResponse {
  return {
    workspaceId: "workspace_trace_test",
    imports: [
      {
        sourceDocumentId: "source_document_1",
        sourceKind: "uploaded_conversation",
        parseStatus: "parsed",
        lifecycleStatus: "merged",
        speakerCount: 2,
        canonicalMessageCount: 42,
        importQualityStatus: "parsed",
        createdAt: "2026-07-01T00:00:00.000Z"
      }
    ],
    profileBuilds: [
      {
        profileBuildRunId: "profile_build_run_1",
        status: "completed",
        sourceDocumentIds: ["source_document_1"],
        targetRoleIds: ["role_target"],
        stepCount: 7,
        workflowToolCallCount: 4,
        providerTraceCount: 1,
        createdAt: "2026-07-01T00:01:00.000Z",
        updatedAt: "2026-07-01T00:02:00.000Z"
      }
    ],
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
    queueOutbox: [
      {
        outboxId: "queue_outbox_1",
        queueName: "profile-build",
        jobName: "start_profile_build",
        status: "sent",
        attemptCount: 1,
        createdAt: "2026-07-01T00:00:30.000Z"
      }
    ],
    workerRuns: [
      {
        workerRunId: "worker_run_1",
        queueName: "profile-build",
        jobId: "profile-build:profile_build_run_1",
        workerName: "profile-build-worker",
        status: "succeeded",
        attemptNumber: 1,
        startedAt: "2026-07-01T00:00:35.000Z",
        finishedAt: "2026-07-01T00:01:35.000Z"
      }
    ],
    issues: [
      {
        id: "trace_issue_1",
        workspaceId: "workspace_trace_test",
        traceScope: "profile_build",
        scopeId: "profile_build_run_1",
        severity: "warning",
        issueCode: "PROVIDER_RETRY_REDACTED",
        message: "Provider retry summary redacted.",
        createdAt: "2026-07-01T00:02:30.000Z"
      }
    ]
  };
}
