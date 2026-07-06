// DeepAgent runtime tests for Persona Chat profile read tool bindings (tool surface v2).
import { describe, expect, it } from "vitest";
import {
  callPersonaChatProfileReadTool,
  createPersonaChatProfileReadTools,
  personaChatProfileReadToolNames,
  type PersonaChatProfileReadToolReader
} from "./index";

// Fake reader implementing the full v2 reader interface. role_profile/dialogue_style direct reads
// stay on the reader (orchestrator-owned, not loop tools); the three RAG domains are unified
// search_*_memory tools, and the history pair rounds out the seven-tool surface.
const reader: PersonaChatProfileReadToolReader = {
  // Returns a workspace role block for runtime dispatch tests.
  async listWorkspaceRoles() {
    return { profileBlock: "[WorkspaceRoles]\nroles:\n- roleId: role_1\n[/WorkspaceRoles]" };
  },
  // Returns a Voice-Core identity section block for direct-fetch dispatch tests.
  async getRoleProfileBlock(input) {
    return { profileBlock: `[ProfileBlock]\nblockId: block_${input.section}\nsection: ${input.section}\n[/ProfileBlock]` };
  },
  // Returns a relationship-memory search block for runtime dispatch tests.
  async searchRelationshipMemory() {
    return { profileBlock: "[ProfileBlock]\nblockId: block_relationship\nsection: relationship_memory\n[/ProfileBlock]" };
  },
  // Returns a topic-memory search block for runtime dispatch tests.
  async searchTopicMemory() {
    return { profileBlock: "[ProfileBlock]\nblockId: block_topic\nsection: topic_memory\n[/ProfileBlock]" };
  },
  // Returns a decision-memory search block for runtime dispatch tests.
  async searchDecisionMemory() {
    return { profileBlock: "[ProfileBlock]\nblockId: block_decision\nsection: decision_action\n[/ProfileBlock]" };
  },
  // Returns a history-session header block for runtime dispatch tests.
  async listHistorySessions() {
    return { profileBlock: "[HistorySessions]\nsessions:\n- sessionId: session_prev\n[/HistorySessions]" };
  },
  // Returns a history-message block for runtime dispatch tests.
  async getHistoryMessages() {
    return { profileBlock: "[HistoryBlock]\nblockId: history_1\n[/HistoryBlock]" };
  },
  // Returns an empty memory index for runtime dispatch tests.
  async readMemoryIndex() {
    return { relationships: [], topics: [], decisions: [] };
  }
};

describe("Persona Chat profile read tool bindings", () => {
  it("binds every registered profile read tool as read-only Persona Chat surface", () => {
    const tools = createPersonaChatProfileReadTools(reader);

    expect(tools.map((tool) => tool.name)).toEqual([...personaChatProfileReadToolNames]);
    for (const tool of tools) {
      expect(tool.surface.runtime).toBe("read_tool");
      expect(tool.surface.dbWritePermission).toBe("none");
      expect(tool.surface.allowedCallers).toContain("persona_chat");
    }
  });

  it("dispatches profile read calls through contract parsers", async () => {
    const tools = createPersonaChatProfileReadTools(reader);
    const rolesBlock = await callPersonaChatProfileReadTool(tools, "list_workspace_roles", {
      workspaceId: "workspace_1"
    });
    const relationshipBlock = await callPersonaChatProfileReadTool(tools, "search_relationship_memory", {
      workspaceId: "workspace_1",
      roleId: "role_1",
      query: "planning"
    });
    const topicBlock = await callPersonaChatProfileReadTool(tools, "search_topic_memory", {
      workspaceId: "workspace_1",
      roleId: "role_1",
      query: "planning"
    });
    const decisionBlock = await callPersonaChatProfileReadTool(tools, "search_decision_memory", {
      workspaceId: "workspace_1",
      roleId: "role_1",
      query: "planning"
    });
    const historySessions = await callPersonaChatProfileReadTool(tools, "list_history_sessions", {
      workspaceId: "workspace_1",
      targetRoleId: "role_1"
    });
    const historyMessages = await callPersonaChatProfileReadTool(tools, "get_history_messages", {
      workspaceId: "workspace_1",
      sessionId: "session_1"
    });

    expect(rolesBlock.profileBlock).toContain("WorkspaceRoles");
    expect(relationshipBlock.profileBlock).toContain("relationship_memory");
    expect(topicBlock.profileBlock).toContain("topic_memory");
    expect(decisionBlock.profileBlock).toContain("decision_action");
    expect(historySessions.profileBlock).toContain("HistorySessions");
    expect(historyMessages.profileBlock).toContain("[HistoryBlock]");
  });

  it("rejects invalid tool input before calling the reader", async () => {
    const tools = createPersonaChatProfileReadTools(reader);

    // search_relationship_memory requires a non-empty query (unified search-tool schema v2).
    await expect(
      callPersonaChatProfileReadTool(tools, "search_relationship_memory", {
        workspaceId: "workspace_1",
        roleId: "role_1"
      })
    ).rejects.toThrow();
  });
});
