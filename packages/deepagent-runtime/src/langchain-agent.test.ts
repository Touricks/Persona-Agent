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
        sender: "user",
        text: "How would Alice respond about planning?",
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
