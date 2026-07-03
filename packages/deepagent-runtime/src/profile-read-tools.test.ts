// DeepAgent runtime tests for Persona Chat profile read tool bindings.
import { describe, expect, it } from "vitest";
import {
  callPersonaChatProfileReadTool,
  createPersonaChatProfileReadTools,
  personaChatProfileReadToolNames,
  type PersonaChatProfileReadToolReader
} from "./index";

const reader: PersonaChatProfileReadToolReader = {
  // Returns a workspace role block for runtime dispatch tests.
  async listWorkspaceRoles() {
    return { profileBlock: "[WorkspaceRoles]\nroles:\n- roleId: role_1\n[/WorkspaceRoles]" };
  },
  // Returns a role profile block for runtime dispatch tests.
  async getRoleProfileBlock() {
    return { profileBlock: "[ProfileBlock]\nsection: role_profile\n[/ProfileBlock]" };
  },
  // Returns a relationship profile block for runtime dispatch tests.
  async getRelationshipProfileBlock() {
    return { profileBlock: "[ProfileBlock]\nsection: relationship_memory\n[/ProfileBlock]" };
  },
  // Returns a topic profile block for runtime dispatch tests.
  async searchTopicProfileBlock() {
    return { profileBlock: "[ProfileBlock]\nsection: topic_memory\n[/ProfileBlock]" };
  },
  // Returns a history block for runtime dispatch tests.
  async getChatHistoryBlock() {
    return { profileBlock: "[HistoryBlock]\nblockId: history_1\n[/HistoryBlock]" };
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
    const roleBlock = await callPersonaChatProfileReadTool(tools, "get_role_profile_block", {
      workspaceId: "workspace_1",
      roleId: "role_1",
      section: "role_profile"
    });
    const relationshipBlock = await callPersonaChatProfileReadTool(tools, "get_relationship_profile_block", {
      workspaceId: "workspace_1",
      ownerRoleId: "role_1",
      counterpartRoleId: "role_2"
    });
    const topicBlock = await callPersonaChatProfileReadTool(tools, "search_topic_profile_block", {
      workspaceId: "workspace_1",
      roleId: "role_1",
      topicHint: "planning"
    });
    const historyBlock = await callPersonaChatProfileReadTool(tools, "get_chat_history_block", {
      workspaceId: "workspace_1",
      sessionId: "session_1"
    });

    expect(roleBlock.profileBlock).toContain("role_profile");
    expect(relationshipBlock.profileBlock).toContain("relationship_memory");
    expect(topicBlock.profileBlock).toContain("topic_memory");
    expect(historyBlock.profileBlock).toContain("[HistoryBlock]");
  });

  it("rejects invalid tool input before calling the reader", async () => {
    const tools = createPersonaChatProfileReadTools(reader);

    await expect(
      callPersonaChatProfileReadTool(tools, "get_role_profile_block", {
        workspaceId: "workspace_1",
        roleId: "role_1",
        section: "relationship_memory"
      })
    ).rejects.toThrow();
  });
});
