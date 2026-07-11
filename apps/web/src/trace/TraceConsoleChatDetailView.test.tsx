// Trace Console chat detail render tests for read-only ordered evidence.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { TraceConsoleChatDetailResponse } from "@persona-memory/contracts";
import { TraceConsoleChatDetailView } from "./TraceConsoleChatDetailView";

const now = "2026-07-01T00:00:00.000Z";

test("message-level chat trace renders ordered tool calls and status proof", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleChatDetailView
      detailLevel="message"
      sessionId="chat_session_1"
      state={{ status: "ready", data: chatTraceDetail() }}
      userMessageId="chat_message_user"
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Persona Chat Message Trace");
  expect(html).toContain("User message");
  expect(html).toContain("User message row recorded");
  expect(html).toContain("Persona Agent reply");
  expect(html).toContain("Persona Agent reply row recorded");
  expect(html).toContain("fetch_persona_identity");
  expect(html).toContain("assess_persona_reply_status");
  expect(html).toContain("generate_persona_reply");
  expect(html).toContain("Status before final response");
  expect(html).toContain("Saved replyStatus matches tool output");
  expect(html).toContain("ProfileBlocks");
  expect(html).toContain("1 block retrieved");
  expect(html).toContain("4 ordered tool traces");
  expect(html).toContain("Agent strategy");
  expect(html).toContain("langchain");
  expect(html).toContain("Agent rounds");
  expect(html).toContain("Stop reason");
  expect(html).toContain("completed");
  expect(html).toContain("Fallback reason");
  expect(html).toContain("none");
  // Retrieval-loop intermediate turns (084 §7): tool_use request + tool_result summary, values redacted.
  expect(html).toContain("Retrieval loop turns");
  expect(html).toContain("Tool request");
  expect(html).toContain("Tool result");
  expect(html).toContain("relationship_memory");
  expect(html).toContain("1 block");
  expect(html).toContain("1 argument");
  expect(html).not.toContain("How should planning work?");
  expect(html).not.toContain("Planning should use the stored profile context.");
  expect(html).not.toContain("profile_block_role");
  expect(html).not.toContain("Rerun");
  expect(html).not.toContain("Import this chat to memory");
  expect(html).not.toContain("Import transcript");
  expect(html).not.toContain("manual DTO");
});

test("conversation-level chat trace renders audit summary", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleChatDetailView
      detailLevel="session"
      sessionId="chat_session_1"
      state={{ status: "ready", data: chatTraceDetail() }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Persona Chat Conversation Trace");
  expect(html).toContain("Conversation metadata");
  expect(html).toContain("4 messages");
  expect(html).toContain("4 tool calls");
  expect(html).toContain("1 traces");
  expect(html).toContain("1 status tool calls");
  expect(html).toContain("0% fallback rate");
  expect(html).toContain("Conversation identifiers");
  expect(html).not.toContain("Product API");
});

test("conversation-level chat trace renders per-user-message drill-down links", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleChatDetailView
      detailLevel="session"
      sessionId="chat_session_1"
      state={{ status: "ready", data: chatTraceDetail() }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Message trace entry points");
  expect(html).toContain("View message detail (provider calls)");
  expect(html).toContain('href="/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_user"');
});

test("message-level chat trace omits the message index panel", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleChatDetailView
      detailLevel="message"
      sessionId="chat_session_1"
      state={{ status: "ready", data: chatTraceDetail() }}
      userMessageId="chat_message_user"
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).not.toContain("Message trace entry points");
  expect(html).not.toContain("View message detail (provider calls)");
});

test("conversation-level chat trace renders empty state without user messages", () => {
  const detail = chatTraceDetail();
  detail.messages = detail.messages.filter((message) => message.sender !== "user");

  const html = renderToStaticMarkup(
    <TraceConsoleChatDetailView
      detailLevel="session"
      sessionId="chat_session_1"
      state={{ status: "ready", data: detail }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Message trace entry points");
  expect(html).toContain("No user messages recorded.");
  expect(html).not.toContain("View message detail (provider calls)");
});

test("chat trace detail renders typed unavailable state", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleChatDetailView
      detailLevel="message"
      sessionId="chat_session_1"
      state={{
        status: "unavailable",
        workspaceId: "workspace_trace_test",
        message: "User message was not found.",
        statusCode: 404
      }}
      userMessageId="missing"
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Trace detail unavailable");
  expect(html).toContain("User message was not found.");
  expect(html).toContain("Status 404");
});

// Builds a representative chat trace detail fixture.
function chatTraceDetail(): TraceConsoleChatDetailResponse {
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
        content: { kind: "text", text: "How should planning work?" },
        createdAt: now
      },
      {
        id: "chat_message_agent",
        sessionId: "chat_session_1",
        sender: "assistant",
        channel: "chat",
        content: { kind: "text", text: "Planning should use the stored profile context." },
        replyStatus: "answered",
        createdAt: now
      },
      {
        id: "chat_message_tooluse",
        sessionId: "chat_session_1",
        sender: "assistant",
        channel: "trace",
        content: { kind: "tool_use", toolCalls: [{ toolCallId: "call_rel", toolName: "search_relationship_memory", args: { query: "How should planning work?" } }] },
        createdAt: now
      },
      {
        id: "chat_message_toolresult",
        sessionId: "chat_session_1",
        sender: "tool",
        channel: "trace",
        content: {
          kind: "tool_result",
          toolCallId: "call_rel",
          toolName: "search_relationship_memory",
          toolKind: "profile_read",
          status: "succeeded",
          summary: { section: "relationship_memory", profileBlockIds: ["profile_block_role"], outputLength: 30 }
        },
        createdAt: now
      }
    ],
    toolCalls: [
      {
        id: "tool_roles",
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_user",
        toolName: "list_workspace_roles",
        toolKind: "profile_read",
        inputSummary: { workspaceId: "workspace_trace_test" },
        outputSummary: { profileBlockIds: [] },
        status: "succeeded",
        createdAt: "2026-07-01T00:00:00.000Z"
      },
      {
        id: "tool_profile",
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_user",
        toolName: "fetch_persona_identity",
        toolKind: "profile_read",
        inputSummary: { sections: ["role_profile", "dialogue_style"] },
        outputSummary: { profileBlockIds: ["profile_block_role"] },
        status: "succeeded",
        createdAt: "2026-07-01T00:00:01.000Z"
      },
      {
        id: "tool_status",
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_user",
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status",
        inputSummary: { retrievedProfileBlockCount: 1 },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded",
        createdAt: "2026-07-01T00:00:02.000Z"
      },
      {
        id: "tool_final",
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_user",
        toolName: "generate_persona_reply",
        toolKind: "trace",
        inputSummary: { lockedReplyStatus: "answered" },
        outputSummary: { providerResponseId: "response_1", outputTextLength: 47, latencyMs: 12 },
        status: "succeeded",
        createdAt: "2026-07-01T00:00:03.000Z"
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
        usedProfileBlockIds: ["profile_block_role"],
        toolCallTraceIds: ["tool_roles", "tool_profile", "tool_status", "tool_final"],
        replyStatus: "answered",
        strategy: "langchain",
        fallbackReason: null,
        rounds: 2,
        stopReason: "completed",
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
