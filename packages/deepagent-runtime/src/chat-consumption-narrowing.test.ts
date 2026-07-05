// Tests for B2 chat consumption narrowing: partial persona versions stay conversational,
// insufficient_profile is reserved for a missing/empty role_profile core section or zero
// retrieval, empty sections never enter missingProfileSignals, Chinese ambiguity is detected on
// the regex_fallback path, and a LangChain zero-block run falls back to the fixed plan.
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { describe, expect, it } from "vitest";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatLangChainModel,
  type PersonaChatOrchestratorRepository,
  type PersonaChatProfileReadToolReader,
  type PersonaChatReplyPersistenceInput
} from "./index";
import type { PersonaChatProviderToolSchema } from "./langchain/tools";

type RoleSection = "role_profile" | "dialogue_style" | "decision_action";

describe("chat consumption narrowing", () => {
  it("answers with a degradation note when non-core sections are empty (image2 scenario)", async () => {
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptySections: ["decision_action"] }),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("answered");
    const statusCall = requireToolCall(persisted, "assess_persona_reply_status");
    expect(statusCall.outputSummary).toMatchObject({
      status: "answered",
      emptySections: ["decision_action"]
    });
    expect(statusCall.outputSummary.shortBoundaryNote).toContain("decision_action");
    // The empty section still records a succeeded read row, not a failure.
    const emptyRead = persisted.toolCalls.find(
      (call) => call.toolName === "get_role_profile_block" && call.inputSummary.section === "decision_action"
    );
    expect(emptyRead?.status).toBe("succeeded");
    expect(emptyRead?.outputSummary).toMatchObject({ emptySection: true });
    // Only present sections reach the final provider input.
    expect(provider.inputs[0]?.profileBlocks.map((block) => /section: (\S+)/u.exec(block)?.[1])).toEqual([
      "role_profile",
      "dialogue_style"
    ]);
  });

  it("keeps insufficient_profile when the role_profile section is empty", async () => {
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptySections: ["role_profile"] }),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("insufficient_profile");
    expect(requireToolCall(persisted, "assess_persona_reply_status").outputSummary).toMatchObject({
      status: "insufficient_profile",
      reasonCode: "missing_role_profile",
      emptySections: ["role_profile"]
    });
  });

  it("does not push empty sections into missing-profile signals", async () => {
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptySections: ["dialogue_style", "decision_action"] }),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("answered");
    const statusCall = requireToolCall(persisted, "assess_persona_reply_status");
    expect(statusCall.inputSummary).toMatchObject({ missingProfileSignalCount: 0, emptySectionCount: 2 });
    expect(persisted.toolCalls.filter((call) => call.status === "failed")).toEqual([]);
  });

  it("degrades a non-core section read failure to answered instead of refusing", async () => {
    // decision_action read failure (generic error) with role_profile present and non-empty retrieval
    // no longer forces a refusal after B2 narrowing.
    const repository = createRepository("How would Alice respond about planning?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ missingSections: ["decision_action"] }),
      provider,
      repository
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("answered");
  });

  it("locks needs_clarification for a Chinese demonstrative-reference question", async () => {
    const repository = createRepository("那件事你怎么看？");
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
      reasonCode: "ambiguous_topic",
      clarificationSlot: "topic",
      signalSource: "regex_fallback"
    });
  });

  it("falls back to the fixed plan when a LangChain run retrieves zero blocks", async () => {
    const repository = createRepository("How would Alice respond about planning?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      runtime: "langchain",
      langchainModel: createZeroBlockModel()
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.strategy).toBe("fixed");
    expect(persisted.stopReason).toBe("fallback");
    expect(persisted.fallbackReason).toBe("langchain_zero_blocks");
    // The fixed fallback recovered real blocks, so the reply is not a refusal.
    expect(persisted.replyStatus).toBe("answered");
    expect(persisted.usedProfileBlockIds).toEqual(expect.arrayContaining(["block_role", "block_topic"]));
  });
});

// Typed empty-section error mirroring the repository's PROFILE_SECTION_EMPTY duck-typed contract.
class FakeSectionEmptyError extends Error {
  readonly code = "PROFILE_SECTION_EMPTY";

  // Creates a fake empty-section error for a named role section.
  constructor(section: string) {
    super(`${section} has no profile blocks`);
    this.name = "FakeSectionEmptyError";
  }
}

// Returns the single persisted reply bundle or fails the test.
function requirePersisted(repository: ReturnType<typeof createRepository>): PersonaChatReplyPersistenceInput {
  expect(repository.persisted).toHaveLength(1);
  const persisted = repository.persisted[0];
  if (persisted === undefined) {
    throw new Error("Narrowing test expected one persisted reply bundle.");
  }
  return persisted;
}

// Returns the first persisted tool call with the given name or fails the test.
function requireToolCall(persisted: PersonaChatReplyPersistenceInput, toolName: string) {
  const call = persisted.toolCalls.find((item) => item.toolName === toolName);
  if (call === undefined) {
    throw new Error(`Narrowing test expected persisted tool call '${toolName}'.`);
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

// Creates a fake profile reader that can simulate empty sections and hard read failures.
function createProfileReader(input: { emptySections?: RoleSection[]; missingSections?: RoleSection[] } = {}): PersonaChatProfileReadToolReader {
  const emptySections = new Set(input.emptySections ?? []);
  const missingSections = new Set(input.missingSections ?? []);
  return {
    async listWorkspaceRoles() {
      return { profileBlock: "[WorkspaceRoles]\nroles:\n- roleId: role_target; displayName: Alice; profileClass: target\n[/WorkspaceRoles]" };
    },
    async getRoleProfileBlock(request) {
      if (emptySections.has(request.section)) {
        throw new FakeSectionEmptyError(request.section);
      }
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
function createProvider(): PersonaChatFinalReplyProvider & { inputs: Array<{ profileBlocks: string[] }> } {
  const inputs: Array<{ profileBlocks: string[] }> = [];
  return {
    inputs,
    async generatePersonaReply(input) {
      inputs.push({ profileBlocks: [...input.profileBlocks] });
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

// Creates a scripted LangChain model that emits empty signals without reading any blocks.
function createZeroBlockModel(): PersonaChatLangChainModel {
  return {
    async ensureFunctionCallingAvailable() {
      return;
    },
    async invoke(_messages: BaseMessage[], _options: { tools: readonly PersonaChatProviderToolSchema[] }) {
      return new AIMessage({
        content: "",
        tool_calls: [
          {
            name: "emit_persona_reply_signals",
            args: { ambiguitySignals: [], missingProfileSignals: [], topicHint: null },
            id: "emit_call",
            type: "tool_call"
          }
        ]
      });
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
