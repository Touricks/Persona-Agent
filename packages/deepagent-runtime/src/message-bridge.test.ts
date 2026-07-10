// Pure-projection tests for the message-bridge adapter pair (D6): the contract↔LangChain role
// mapping, toBaseMessages channel/budget behavior, and the round-trip / determinism properties.
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import type { PersonaChatMessage } from "@persona-memory/contracts";
import { describe, expect, it } from "vitest";
import {
  buildToolResultMessage,
  fromAIMessage,
  renderToolResultText,
  senderByMessageType,
  toBaseMessages
} from "./langchain/message-bridge";

// Builds a chat-channel text message row fixture.
function chatText(id: string, sender: "user" | "assistant", text: string): PersonaChatMessage {
  return {
    id,
    sessionId: "session_1",
    sender,
    channel: "chat",
    content: { kind: "text", text },
    createdAt: "2026-07-09T00:00:00.000Z"
  };
}

describe("message-bridge", () => {
  it("maps the four LangChain message types onto the single sender vocabulary", () => {
    expect(senderByMessageType).toEqual({ human: "user", ai: "assistant", system: "system", tool: "tool" });
  });

  it("projects chat-channel rows into human/ai BaseMessages, excluding the current message", () => {
    const messages = [
      chatText("m1", "user", "Hi"),
      chatText("m2", "assistant", "Hello"),
      chatText("m3", "user", "current")
    ];
    const base = toBaseMessages(messages, { channel: "chat", excludeMessageId: "m3" });

    expect(base).toHaveLength(2);
    expect(base[0]).toBeInstanceOf(HumanMessage);
    expect(base[1]).toBeInstanceOf(AIMessage);
    expect(base[0]?.content).toBe("Hi");
    expect(base[1]?.content).toBe("Hello");
  });

  it("excludes trace-channel rows when projecting the chat channel", () => {
    const traceRow: PersonaChatMessage = {
      id: "t1",
      sessionId: "session_1",
      sender: "assistant",
      channel: "trace",
      content: { kind: "tool_use", toolCalls: [{ toolCallId: "call_1", toolName: "search_topic_memory", args: {} }] },
      createdAt: "2026-07-09T00:00:00.000Z"
    };
    const base = toBaseMessages([chatText("m1", "user", "Hi"), traceRow], { channel: "chat" });

    expect(base).toHaveLength(1);
    expect(base[0]).toBeInstanceOf(HumanMessage);
  });

  it("keeps the newest whole turns within the char budget (drop-oldest)", () => {
    const messages = [
      chatText("m1", "user", "AAAA"),
      chatText("m2", "assistant", "BBBB"),
      chatText("m3", "user", "CCCC")
    ];
    const base = toBaseMessages(messages, { channel: "chat", charBudget: 8 });

    expect(base.map((message) => message.content)).toEqual(["BBBB", "CCCC"]);
  });

  it("round-trips assistant text byte-for-byte through fromAIMessage", () => {
    const loopMessage = fromAIMessage(new AIMessage({ content: "concise plan" }));

    expect(loopMessage).toEqual({ sender: "assistant", content: { kind: "text", text: "concise plan" } });
  });

  it("round-trips tool_call structure through fromAIMessage", () => {
    const loopMessage = fromAIMessage(
      new AIMessage({
        content: "",
        tool_calls: [{ id: "call_9", name: "search_relationship_memory", args: { query: "planning" }, type: "tool_call" }]
      })
    );

    expect(loopMessage).toEqual({
      sender: "assistant",
      content: {
        kind: "tool_use",
        toolCalls: [{ toolCallId: "call_9", toolName: "search_relationship_memory", args: { query: "planning" } }]
      }
    });
  });

  it("rebuilds a ToolMessage with the shared tool_call_id from a tool_result row", () => {
    const toolResultMessage = buildToolResultMessage({
      toolCallId: "call_7",
      toolName: "search_topic_memory",
      toolKind: "profile_read",
      status: "succeeded",
      summary: { profileBlockIds: ["block_topic"], section: "topic_memory", outputLength: 42 }
    });
    const [base] = toBaseMessages(
      [{ id: "t1", sessionId: "session_1", sender: "tool", channel: "trace", content: toolResultMessage.content, createdAt: "2026-07-09T00:00:00.000Z" }],
      { channel: "trace" }
    );

    expect(base).toBeInstanceOf(ToolMessage);
    expect((base as ToolMessage).tool_call_id).toBe("call_7");
  });

  it("renders tool_result text deterministically with a stable key order", () => {
    const rendered = renderToolResultText({
      kind: "tool_result",
      toolCallId: "call_7",
      toolName: "search_topic_memory",
      toolKind: "profile_read",
      status: "succeeded",
      summary: { profileBlockIds: ["block_topic"], section: "topic_memory", query: "planning", outputLength: 42 }
    });

    expect(rendered).toBe("tool_result: search_topic_memory; status: succeeded; section: topic_memory; query: planning; blocks: block_topic; outputLength: 42");
    // Determinism: same input → identical bytes.
    expect(
      renderToolResultText({
        kind: "tool_result",
        toolCallId: "call_7",
        toolName: "search_topic_memory",
        toolKind: "profile_read",
        status: "succeeded",
        summary: { profileBlockIds: ["block_topic"], section: "topic_memory", query: "planning", outputLength: 42 }
      })
    ).toBe(rendered);
  });

  it("projects a system row into a SystemMessage", () => {
    const [base] = toBaseMessages(
      [{ id: "s1", sessionId: "session_1", sender: "system", channel: "trace", content: { kind: "text", text: "policy" }, createdAt: "2026-07-09T00:00:00.000Z" }],
      { channel: "trace" }
    );

    expect(base).toBeInstanceOf(SystemMessage);
    expect(base?.content).toBe("policy");
  });
});
