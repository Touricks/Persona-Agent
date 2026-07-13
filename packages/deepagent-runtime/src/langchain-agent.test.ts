// LangChain retrieval loop tests for Persona Chat tool bounds and trace ordering.
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { describe, expect, it } from "vitest";
import { runLangChainRetrieval, type PersonaChatLangChainModel } from "./langchain/agent";
import type { PersonaChatProviderToolSchema } from "./langchain/tools";
import type { PersonaChatProfileReadToolReader } from "./orchestrator";

describe("Persona Chat LangChain retrieval loop", () => {
  it("runs model-selected read tools then emits reply signals", async () => {
    const model = createScriptedModel([
      toolCall("search_topic_memory", {
        workspaceId: "workspace_1",
        roleId: "role_target",
        query: "planning"
      }),
      toolCall("emit_persona_reply_signals", {
        ambiguitySignals: [],
        missingProfileSignals: [],
        topicHint: "planning"
      })
    ]);
    const result = await runLangChainRetrieval(baseLoopInput(model));

    expect(result.run).toMatchObject({ strategy: "langchain", stopReason: "completed", rounds: 2 });
    expect(result.profileBlockIds).toEqual(["block_topic"]);
    expect(result.topicHint).toBe("planning");
    expect(result.toolCalls.map((entry) => entry.toolName)).toEqual(["search_topic_memory", "emit_persona_reply_signals"]);
    // S2: each loop round is buffered as a trace-channel message input — the assistant tool_use turn
    // then the tool_result turn, in observed order, with tool_call ids shared across the pair.
    expect(
      result.loopMessages.map((message) => ({
        sender: message.sender,
        kind: message.content.kind,
        ...(message.content.kind === "tool_use"
          ? { toolName: message.content.toolCalls[0]?.toolName }
          : message.content.kind === "tool_result"
            ? { toolName: message.content.toolName, status: message.content.status }
            : {})
      }))
    ).toEqual([
      { sender: "assistant", kind: "tool_use", toolName: "search_topic_memory" },
      { sender: "tool", kind: "tool_result", toolName: "search_topic_memory", status: "succeeded" },
      { sender: "assistant", kind: "tool_use", toolName: "emit_persona_reply_signals" },
      { sender: "tool", kind: "tool_result", toolName: "emit_persona_reply_signals", status: "succeeded" }
    ]);
  });

  it("rejects workflow-control tool calls outside the registry allowlist", async () => {
    const model = createScriptedModel([
      toolCall("merge_profile_patch", {
        profileBuildRunId: "run_1"
      })
    ]);
    const result = await runLangChainRetrieval(baseLoopInput(model));

    expect(result.run).toMatchObject({ strategy: "langchain", stopReason: "fallback", fallbackReason: "unknown_tool:merge_profile_patch" });
    expect(result.toolCalls).toEqual([
      expect.objectContaining({
        toolName: "merge_profile_patch",
        toolKind: "workflow_control",
        status: "rejected"
      })
    ]);
  });

  it("stops at max rounds when the model never emits signals", async () => {
    const model = createScriptedModel([noToolCall(), noToolCall()]);
    const result = await runLangChainRetrieval(baseLoopInput(model, 2));

    expect(result.run).toMatchObject({
      strategy: "langchain",
      rounds: 2,
      stopReason: "max_rounds",
      fallbackReason: "max_rounds_without_signals"
    });
  });

  it("099: does not echo a plain-text round back to the provider and forces emit on the next round", async () => {
    const { model, calls } = createCapturingModel([
      plainTextReply("Hello there! How's your day going?"),
      toolCall("emit_persona_reply_signals", { ambiguitySignals: [], missingProfileSignals: [], topicHint: null })
    ]);
    const result = await runLangChainRetrieval(baseLoopInput(model));

    expect(calls).toHaveLength(2);
    // Round 1 ran under auto; because the plain-text reply is NOT pushed into messages, round 2's request
    // tail stays a user item — no trailing assistant continuation item that doubao-seed-2-1-pro rejects.
    const round2Messages = calls[1]?.messages ?? [];
    expect(round2Messages[round2Messages.length - 1]?._getType()).toBe("human");
    expect(round2Messages.some((message) => message._getType() === "ai")).toBe(false);
    // The plain-text round escalates the next round to force signal emission.
    expect(calls[1]?.toolChoice).toBe("emit_persona_reply_signals");
    expect(result.run).toMatchObject({ strategy: "langchain", stopReason: "completed", rounds: 2 });
  });

  it("099: round1 plain-text then round2 forced emit closes with signals, not a fallback", async () => {
    const { model } = createCapturingModel([
      plainTextReply("Hi! Nice to hear from you."),
      toolCall("emit_persona_reply_signals", { ambiguitySignals: [], missingProfileSignals: [], topicHint: "planning" })
    ]);
    const result = await runLangChainRetrieval(baseLoopInput(model));

    expect(result.run).toMatchObject({ strategy: "langchain", stopReason: "completed", rounds: 2 });
    expect(result.run.fallbackReason).toBeUndefined();
    expect(result.topicHint).toBe("planning");
    // The plain-text round is still recorded as a trace-channel row (trace truthfulness) even though it
    // was never echoed back to the provider.
    expect(result.loopMessages.map((message) => message.content.kind)).toEqual(["text", "tool_use", "tool_result"]);
  });

  it("099: terminates via the max_rounds fallback when the forced-emit round still returns no tool call", async () => {
    const { model, calls } = createCapturingModel([plainTextReply("Hello!"), plainTextReply("Still chatting.")]);
    const result = await runLangChainRetrieval(baseLoopInput(model));

    // Round 1 plain-text escalates; round 2 is forced to emit but still returns text, so the loop breaks
    // early into the max_rounds fallback instead of spinning all the way to maxToolRounds (6 here).
    expect(calls).toHaveLength(2);
    expect(calls[1]?.toolChoice).toBe("emit_persona_reply_signals");
    expect(result.run).toMatchObject({
      strategy: "langchain",
      stopReason: "max_rounds",
      fallbackReason: "max_rounds_without_signals",
      rounds: 2
    });
  });
});

// Creates the common loop input fixture for LangChain tests.
function baseLoopInput(model: PersonaChatLangChainModel, maxToolRounds = 6): Parameters<typeof runLangChainRetrieval>[0] {
  return {
    model,
    reader: createReader(),
    workspaceId: "workspace_1",
    sessionId: "session_1",
    userMessageId: "message_user_1",
    targetRoleId: "role_target",
    personaCommitId: "commit_1",
    userMessageText: "How would Alice respond about planning?",
    recentMessages: [
      {
        id: "message_user_1",
        sessionId: "session_1",
        sender: "user" as const,
        channel: "chat" as const,
        content: { kind: "text" as const, text: "How would Alice respond about planning?" },
        createdAt: "2026-07-03T00:00:00.000Z"
      }
    ],
    maxToolRounds
  };
}

// Creates a fake profile reader implementing the v2 reader interface (deterministic string blocks).
function createReader(): PersonaChatProfileReadToolReader {
  return {
    async listWorkspaceRoles() {
      return { profileBlock: "[WorkspaceRoles]\nroles:\n- roleId: role_target\n[/WorkspaceRoles]" };
    },
    async getRoleProfileBlock(input) {
      return { profileBlock: profileBlock(`block_${input.section}`, input.section) };
    },
    async searchRelationshipMemory() {
      return { profileBlock: profileBlock("block_relationship", "relationship_memory") };
    },
    async searchTopicMemory() {
      return { profileBlock: profileBlock("block_topic", "topic_memory") };
    },
    async searchDecisionMemory() {
      return { profileBlock: profileBlock("block_decision", "decision_action") };
    },
    async listHistorySessions() {
      return { profileBlock: "[HistorySessions]\nsessions:\n- sessionId: session_prev\n[/HistorySessions]" };
    },
    async getHistoryMessages() {
      return { profileBlock: "[HistoryBlock]\nblockId: history_1\nmessages:\n[/HistoryBlock]" };
    },
    async readMemoryIndex() {
      return { relationships: [], topics: [], decisions: [] };
    }
  };
}

// Creates a scripted LangChain model for deterministic loop tests.
function createScriptedModel(script: AIMessage[]): PersonaChatLangChainModel {
  let index = 0;
  return {
    async ensureFunctionCallingAvailable() {
      return;
    },
    async invoke(_messages: BaseMessage[], _options: { tools: readonly PersonaChatProviderToolSchema[] }) {
      const message = script[index] ?? noToolCall();
      index += 1;
      return message;
    }
  };
}

// Creates a scripted model that also records each invoke's messages and tool_choice (099: lets tests
// assert the request tail and the escalated tool_choice, not just the run outcome).
function createCapturingModel(script: AIMessage[]): {
  model: PersonaChatLangChainModel;
  calls: Array<{ messages: BaseMessage[]; toolChoice: string }>;
} {
  const calls: Array<{ messages: BaseMessage[]; toolChoice: string }> = [];
  let index = 0;
  const model: PersonaChatLangChainModel = {
    async ensureFunctionCallingAvailable() {
      return;
    },
    async invoke(messages, options) {
      calls.push({ messages: [...messages], toolChoice: options.tool_choice });
      const message = script[index] ?? noToolCall();
      index += 1;
      return message;
    }
  };
  return { model, calls };
}

// Builds a plain-text AIMessage (a chit-chat round with no tool call).
function plainTextReply(text: string): AIMessage {
  return new AIMessage({ content: text });
}

// Builds an AIMessage containing one tool call.
function toolCall(name: string, args: Record<string, unknown>): AIMessage {
  return new AIMessage({
    content: "",
    tool_calls: [{ name, args, id: `${name}_call`, type: "tool_call" }]
  });
}

// Builds an AIMessage with no tool calls.
function noToolCall(): AIMessage {
  return new AIMessage({ content: "continue" });
}

// Builds one profile block fixture.
function profileBlock(blockId: string, section: string): string {
  return ["[ProfileBlock]", `blockId: ${blockId}`, `section: ${section}`, "content:", "- Fixture profile block.", "[/ProfileBlock]"].join("\n");
}
