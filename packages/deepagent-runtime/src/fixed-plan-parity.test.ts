// Characterization tests pinning the fixed retrieval strategy's exact ordered plan.
// The fixed plan is the production circuit-breaker path behind PERSONA_CHAT_RUNTIME
// and LangChain fallback; these tests fail on any drift in tool order, status
// decision, or final provider input shape.
import { describe, expect, it } from "vitest";
import type { PersonaReplyGenerateInput } from "@persona-memory/contracts";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatOrchestratorRepository,
  type PersonaChatProfileReadToolReader,
  type PersonaChatReplyPersistenceInput
} from "./orchestrator";

describe("fixed retrieval plan characterization", () => {
  it("runs the exact ordered plan without a topic hint and locks answered status", async () => {
    const repository = createRepository("How would Alice respond?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.toolCalls.map((call) => `${call.toolName}:${call.status}`)).toEqual([
      "list_workspace_roles:succeeded",
      "get_role_profile_block:succeeded",
      "get_role_profile_block:succeeded",
      "get_role_profile_block:succeeded",
      "assess_persona_reply_status:succeeded",
      "generate_persona_reply:succeeded"
    ]);
    expect(persisted.toolCalls.slice(1, 4).map((call) => call.inputSummary.section)).toEqual([
      "role_profile",
      "dialogue_style",
      "decision_action"
    ]);
    expect(persisted.replyStatus).toBe("answered");
    expect(persisted.strategy).toBe("fixed");
    expect(persisted.rounds).toBe(0);
    expect(persisted.stopReason).toBe("completed");
    expect(persisted.usedProfileBlockIds).toEqual(["block_role", "block_dialogue", "block_decision"]);
    const statusCall = requireToolCall(persisted, "assess_persona_reply_status");
    expect(statusCall.outputSummary).toMatchObject({
      status: "answered",
      reasonCode: "ok_profile_context",
      signalSource: "regex_fallback"
    });
    expect(provider.inputs[0]).toMatchObject({
      lockedReplyStatus: "answered",
      historyBlocks: [],
      userMessage: "How would Alice respond?"
    });
    expect(provider.inputs[0]?.profileBlocks.map((block: string) => /section: (\S+)/u.exec(block)?.[1])).toEqual([
      "role_profile",
      "dialogue_style",
      "decision_action"
    ]);
  });

  it("appends search_topic_profile_block when the English keyword topic hint fires", async () => {
    const repository = createRepository("How would Alice respond about planning?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.toolCalls.map((call) => call.toolName)).toEqual([
      "list_workspace_roles",
      "get_role_profile_block",
      "get_role_profile_block",
      "get_role_profile_block",
      "search_topic_profile_block",
      "assess_persona_reply_status",
      "generate_persona_reply"
    ]);
    expect(requireToolCall(persisted, "search_topic_profile_block").inputSummary).toMatchObject({ topicHint: "planning" });
    expect(persisted.usedProfileBlockIds).toContain("block_topic");
  });

  it("locks insufficient_profile with failed section calls when all role sections are missing", async () => {
    const repository = createRepository("How would Alice respond?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ missingSections: ["role_profile", "dialogue_style", "decision_action"] }),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.toolCalls.map((call) => `${call.toolName}:${call.status}`)).toEqual([
      "list_workspace_roles:succeeded",
      "get_role_profile_block:failed",
      "get_role_profile_block:failed",
      "get_role_profile_block:failed",
      "assess_persona_reply_status:succeeded",
      "generate_persona_reply:succeeded"
    ]);
    expect(persisted.replyStatus).toBe("insufficient_profile");
    expect(provider.inputs[0]).toMatchObject({ lockedReplyStatus: "insufficient_profile", profileBlocks: [] });
  });

  it("locks needs_clarification from the English ambiguity regex fallback", async () => {
    const repository = createRepository("Which target should reply here?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("needs_clarification");
    expect(requireToolCall(persisted, "assess_persona_reply_status").outputSummary).toMatchObject({
      status: "needs_clarification",
      reasonCode: "ambiguous_target_role",
      clarificationSlot: "target_role",
      signalSource: "regex_fallback"
    });
  });
});

// Returns the single persisted reply bundle or fails the test.
function requirePersisted(repository: ReturnType<typeof createRepository>): PersonaChatReplyPersistenceInput {
  expect(repository.persisted).toHaveLength(1);
  const persisted = repository.persisted[0];
  if (persisted === undefined) {
    throw new Error("Fixed plan test expected one persisted reply bundle.");
  }
  return persisted;
}

// Returns the first persisted tool call with the given name or fails the test.
function requireToolCall(persisted: PersonaChatReplyPersistenceInput, toolName: string) {
  const call = persisted.toolCalls.find((item) => item.toolName === toolName);
  if (call === undefined) {
    throw new Error(`Fixed plan test expected persisted tool call '${toolName}'.`);
  }
  return call;
}

// Creates a deterministic fake durable repository boundary.
function createRepository(userMessageText: string): PersonaChatOrchestratorRepository & { persisted: PersonaChatReplyPersistenceInput[] } {
  const persisted: PersonaChatReplyPersistenceInput[] = [];
  return {
    persisted,
    async getPersonaChatResponseStatus() {
      return { sessionId: "session_1", userMessageId: "message_user_1", status: "pending" };
    },
    async getPersonaChatSessionDetail() {
      const now = "2026-07-01T00:00:00.000Z";
      return {
        session: {
          id: "session_1",
          workspaceId: "workspace_1",
          personaAgentId: "persona_agent_1",
          targetRoleId: "role_target",
          defaultCommitId: "commit_1",
          status: "active",
          createdAt: now,
          updatedAt: now
        },
        targetRole: {
          id: "role_target",
          workspaceId: "workspace_1",
          displayName: "Alice",
          note: "Target role",
          hasActivePersonaDocument: true,
          activeCommitId: "commit_1",
          activeCommitNumber: 1,
          activeCommitCreatedAt: now,
          createdAt: now,
          updatedAt: now
        },
        defaultCommitId: "commit_1",
        activeCommitNumber: 1,
        activeCommitCreatedAt: now
      };
    },
    async listPersonaChatMessages() {
      return {
        messages: [
          {
            id: "message_user_1",
            sessionId: "session_1",
            sender: "user",
            text: userMessageText,
            createdAt: "2026-07-01T00:00:00.000Z"
          }
        ]
      };
    },
    async recordPersonaChatReplyForUserMessage(persistenceInput) {
      persisted.push(persistenceInput);
      return {
        status: "created",
        personaMessage: {
          id: "message_persona_1",
          sessionId: persistenceInput.sessionId,
          sender: "persona_agent",
          text: persistenceInput.personaMessageText,
          replyStatus: persistenceInput.replyStatus,
          createdAt: "2026-07-01T00:00:00.000Z"
        },
        trace: { id: "trace_1", replyStatus: persistenceInput.replyStatus }
      };
    }
  };
}

// Creates a deterministic fake profile reader boundary returning string blocks.
function createProfileReader(input: { missingSections?: Array<"role_profile" | "dialogue_style" | "decision_action"> } = {}): PersonaChatProfileReadToolReader {
  const missingSections = new Set(input.missingSections ?? []);
  return {
    async listWorkspaceRoles() {
      return { profileBlock: "[WorkspaceRoles]\nroles:\n- roleId: role_target; displayName: Alice; profileClass: target\n[/WorkspaceRoles]" };
    },
    async getRoleProfileBlock(request) {
      if (missingSections.has(request.section)) {
        throw new Error(`${request.section} missing`);
      }
      const blockIdBySection = {
        role_profile: "block_role",
        dialogue_style: "block_dialogue",
        decision_action: "block_decision"
      } as const;
      return { profileBlock: profileBlock(blockIdBySection[request.section], request.section) };
    },
    async getRelationshipProfileBlock() {
      return { profileBlock: profileBlock("block_relationship", "relationship_memory") };
    },
    async searchTopicProfileBlock() {
      return { profileBlock: profileBlock("block_topic", "topic_memory") };
    },
    async getChatHistoryBlock() {
      return { profileBlock: "[HistoryBlock]\nblockId: history_1\n[/HistoryBlock]" };
    }
  };
}

// Creates a deterministic fake external provider boundary that records final inputs.
function createProvider(): PersonaChatFinalReplyProvider & { inputs: PersonaReplyGenerateInput[] } {
  const inputs: PersonaReplyGenerateInput[] = [];
  return {
    inputs,
    async generatePersonaReply(input) {
      inputs.push(input);
      return {
        responseId: "resp_1",
        modelRef: "model_1",
        finalOutput: { messageText: "Deterministic reply." },
        outputTextLength: 20,
        redactedResponse: { outputTextLength: 20 },
        latencyMs: 12
      };
    }
  };
}

// Builds one model-facing string ProfileBlock fixture.
function profileBlock(blockId: string, section: string): string {
  return [
    "[ProfileBlock]",
    `blockId: ${blockId}`,
    "workspace: workspace_1",
    "role: role_target",
    "commit: commit_1",
    `section: ${section}`,
    "content:",
    "- Uses concise planning language.",
    "[/ProfileBlock]"
  ].join("\n");
}
