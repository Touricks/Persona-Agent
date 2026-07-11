// Trace Console client tests for same-origin paths and contract-backed parsing.
import { expect, test, vi } from "vitest";
import {
  buildTraceConsoleChatMessagePath,
  buildTraceConsoleChatModelCallPayloadPath,
  buildTraceConsoleChatModelCallsPath,
  buildTraceConsoleChatSessionPath,
  buildTraceConsoleOverviewPath,
  buildTraceConsoleProfileBuildPath,
  getTraceConsoleChatMessageDetail,
  getTraceConsoleChatModelCallPayload,
  getTraceConsoleChatModelCalls,
  getTraceConsoleChatSessionDetail,
  getTraceConsoleOverview,
  getTraceConsoleProfileBuildDetail
} from "./trace-console-client";

const now = "2026-07-01T00:00:00.000Z";

test("builds same-origin Trace Console paths", () => {
  expect(buildTraceConsoleOverviewPath("workspace trace")).toBe("/api/workspaces/workspace%20trace/trace");
  expect(buildTraceConsoleChatSessionPath("workspace trace", "session 1")).toBe(
    "/api/workspaces/workspace%20trace/trace/chat/session%201"
  );
  expect(buildTraceConsoleChatMessagePath("workspace trace", "session 1", "message 1")).toBe(
    "/api/workspaces/workspace%20trace/trace/chat/session%201/message%201"
  );
  expect(buildTraceConsoleProfileBuildPath("workspace trace", "profile build 1")).toBe(
    "/api/workspaces/workspace%20trace/trace/profile-build/profile%20build%201"
  );
  expect(buildTraceConsoleChatModelCallsPath("workspace trace", "session 1", "message 1")).toBe(
    "/api/workspaces/workspace%20trace/trace/chat/session%201/message%201/model-calls"
  );
  expect(buildTraceConsoleChatModelCallPayloadPath("workspace trace", "session 1", "message 1", "call 1")).toBe(
    "/api/workspaces/workspace%20trace/trace/chat/session%201/message%201/model-calls/call%201"
  );
});

test("loads Trace Console overview through same-origin API by default", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(traceOverviewResponse()));
  const result = await getTraceConsoleOverview("workspace_trace_test", { fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("/api/workspaces/workspace_trace_test/trace");
  expect(result).toMatchObject({ status: "ready", data: { workspaceId: "workspace_trace_test" } });
});

test("loads chat session and message trace details through configured base URL", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(chatTraceResponse())).mockResolvedValueOnce(jsonResponse(chatTraceResponse()));
  const session = await getTraceConsoleChatSessionDetail("workspace_trace_test", "chat_session_1", {
    apiBaseUrl: "http://web.test",
    fetcher
  });
  const message = await getTraceConsoleChatMessageDetail("workspace_trace_test", "chat_session_1", "chat_message_user", {
    apiBaseUrl: "http://web.test",
    fetcher
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1");
  expect(fetcher.mock.calls[1]?.[0]).toBe(
    "http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_user"
  );
  expect(session).toMatchObject({ status: "ready", data: { session: { id: "chat_session_1" } } });
  expect(message).toMatchObject({ status: "ready", data: { traces: [{ replyStatus: "answered" }] } });
});

test("loads profile-build trace detail through configured base URL", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(profileBuildTraceResponse()));
  const result = await getTraceConsoleProfileBuildDetail("workspace_trace_test", "profile_build_run_1", {
    apiBaseUrl: "http://web.test",
    fetcher
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://web.test/api/workspaces/workspace_trace_test/trace/profile-build/profile_build_run_1"
  );
  expect(result).toMatchObject({
    status: "ready",
    data: {
      run: { id: "profile_build_run_1" },
      stepViews: [{ label: "Prepare build" }]
    }
  });
});

test("maps Trace Console error envelopes", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "CHAT_MESSAGE_NOT_FOUND",
          message: "User message was not found."
        }
      },
      404
    )
  );
  const result = await getTraceConsoleChatMessageDetail("workspace_trace_test", "chat_session_1", "missing", { fetcher });

  expect(result).toMatchObject({
    status: "unavailable",
    message: "User message was not found.",
    statusCode: 404
  });
});

test("loads provider model-call reference list through same-origin API", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ modelCalls: [modelCallRef()] }));
  const result = await getTraceConsoleChatModelCalls("workspace_trace_test", "chat_session_1", "chat_message_user", { fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_user/model-calls"
  );
  expect(result).toMatchObject({
    status: "ready",
    data: { modelCalls: [{ id: "model_call_1", callKind: "final_reply", callSeq: 2 }] }
  });
});

test("maps an unparseable provider model-call list to an unavailable state", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ modelCalls: [{ id: "" }] }));
  const result = await getTraceConsoleChatModelCalls("workspace_trace_test", "chat_session_1", "chat_message_user", { fetcher });

  expect(result.status).toBe("unavailable");
});

test("loads a provider model-call payload blob through configured base URL", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({ ref: modelCallRef(), payload: { request: { instructions: "You are the persona." }, meta: { modelRef: "ark-1", durationMs: 12, status: "succeeded", callKind: "final_reply", endpointPath: "/responses", completedAt: now } } })
  );
  const result = await getTraceConsoleChatModelCallPayload("workspace_trace_test", "chat_session_1", "chat_message_user", "model_call_1", {
    apiBaseUrl: "http://web.test",
    fetcher
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_user/model-calls/model_call_1"
  );
  expect(result).toMatchObject({
    status: "ready",
    data: { payload: { request: { instructions: "You are the persona." } } }
  });
});

test("passes through a payload_missing degraded model-call payload", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ ref: modelCallRef(), payload: null, reason: "payload_missing" }));
  const result = await getTraceConsoleChatModelCallPayload("workspace_trace_test", "chat_session_1", "chat_message_user", "model_call_1", { fetcher });

  expect(result).toMatchObject({ status: "ready", data: { payload: null, reason: "payload_missing" } });
});

// Builds a minimal provider model-call reference fixture.
function modelCallRef() {
  return {
    id: "model_call_1",
    workspaceId: "workspace_trace_test",
    sessionId: "chat_session_1",
    userMessageId: "chat_message_user",
    callSeq: 2,
    callKind: "final_reply",
    modelRef: "ark-1",
    status: "succeeded",
    latencyMs: 12,
    tokenUsage: { input_tokens: 100, output_tokens: 40 },
    truncated: false,
    createdAt: now
  };
}

// Builds a minimal Trace Console overview fixture.
function traceOverviewResponse() {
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
        toolCallCount: 2,
        traceCount: 1,
        updatedAt: now
      }
    ],
    queueOutbox: [],
    workerRuns: [],
    issues: []
  };
}

// Builds a minimal Trace Console chat detail fixture.
function chatTraceResponse() {
  return {
    session: {
      id: "chat_session_1",
      workspaceId: "workspace_trace_test",
      personaAgentId: "persona_agent_1",
      targetRoleId: "role_target",
      defaultCommitId: "persona_commit_1",
      status: "active",
      createdAt: now,
      updatedAt: now
    },
    messages: [
      {
        id: "chat_message_user",
        sessionId: "chat_session_1",
        sender: "user",
        channel: "chat",
        content: { kind: "text", text: "Question" },
        createdAt: now
      },
      {
        id: "chat_message_agent",
        sessionId: "chat_session_1",
        sender: "assistant",
        channel: "chat",
        content: { kind: "text", text: "Answer" },
        replyStatus: "answered",
        createdAt: now
      }
    ],
    toolCalls: [
      {
        id: "tool_status",
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_user",
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status",
        inputSummary: {},
        outputSummary: { status: "answered" },
        status: "succeeded",
        createdAt: now
      }
    ],
    traces: [
      {
        id: "chat_trace_1",
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_user",
        targetRoleIds: ["role_target"],
        usedPersonaCommitIds: ["persona_commit_1"],
        usedProfileBlockIds: ["profile_block_1"],
        toolCallTraceIds: ["tool_status"],
        replyStatus: "answered",
        createdAt: now
      }
    ],
    replyStatusAudit: {
      statusToolCallCount: 1,
      personaMessageCount: 1,
      statusToolCallSeenBeforePersonaMessage: true
    },
    issues: []
  };
}

// Builds a minimal Profile Build trace explainability fixture.
function profileBuildTraceResponse() {
  return {
    run: {
      id: "profile_build_run_1",
      workspaceId: "workspace_trace_test",
      sourceDocumentIds: ["source_document_1"],
      targetRoleIds: ["role_target"],
      contextRoleIds: [],
      otherRoleIds: [],
      status: "completed",
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.profile-build.p0",
      resultSummary: {},
      warnings: [],
      createdAt: now,
      updatedAt: now
    },
    steps: [],
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: {
      workspaceId: "workspace_trace_test",
      profileBuildRunId: "profile_build_run_1",
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: [],
    stepViews: [
      {
        stepName: "prepare_build",
        label: "Prepare build",
        description: "Validate source readiness, speaker bindings, target roles, and build policy before queued work starts.",
        status: "succeeded",
        hasPersistedRow: true,
        outputSummary: {}
      }
    ],
    domainProgress: [
      {
        section: "role_profile",
        label: "Role & Identity",
        status: "recorded",
        candidateCount: 1,
        verifiedCount: 1,
        rejectedCount: 0
      }
    ]
  };
}

// Creates a JSON fetch response for mocked client calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
