// DeepAgent runtime tests for Persona Chat orchestration ordering and idempotency.
import { describe, expect, it, vi } from "vitest";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatOrchestratorRepository,
  type PersonaChatProfileReadToolReader,
  type PersonaChatReplyPersistenceInput
} from "./index";

describe("PersonaChatOrchestrator", () => {
  it("retrieves profile blocks, locks status, calls provider, and persists one reply", async () => {
    const repository = createRepository();
    const provider = createProvider("Profile-grounded reply.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository
    });
    const result = await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });
    const persisted = repository.persisted[0];

    expect(result).toMatchObject({
      status: "completed",
      sessionId: "session_1",
      userMessageId: "message_user_1",
      personaMessageId: "message_persona_1",
      traceId: "trace_1",
      replyStatus: "answered"
    });
    expect(provider.generatePersonaReply).toHaveBeenCalledWith({
      lockedReplyStatus: "answered",
      profileBlocks: expect.arrayContaining([expect.stringContaining("section: role_profile")]),
      historyBlocks: [],
      userMessage: "How would Alice respond about planning?"
    });
    expect(persisted?.replyStatus).toBe("answered");
    expect(persisted?.usedPersonaCommitIds).toEqual(["commit_1"]);
    expect(persisted?.usedProfileBlockIds).toEqual(expect.arrayContaining(["block_role", "block_dialogue", "block_decision", "block_topic"]));
    expect(persisted?.toolCalls.map((toolCall) => toolCall.toolName)).toEqual([
      "list_workspace_roles",
      "get_role_profile_block",
      "get_role_profile_block",
      "get_role_profile_block",
      "search_topic_profile_block",
      "assess_persona_reply_status",
      "generate_persona_reply"
    ]);
    expect(persisted?.toolCalls.at(-2)).toMatchObject({
      toolName: "assess_persona_reply_status",
      outputSummary: { status: "answered", reasonCode: "ok_profile_context" }
    });
    expect(persisted?.promptVersion).toBe("persona-reply-generate-v1");
  });

  it("persists the overridden v2 prompt version when AI_PROMPT_OVERRIDES switches the reply prompt", async () => {
    vi.stubEnv("AI_PROMPT_OVERRIDES", "persona.reply.generate.v1=prompt.persona.reply.generate.v2");
    try {
      const repository = createRepository();
      const orchestrator = new PersonaChatOrchestrator({
        profileReader: createProfileReader(),
        provider: createProvider("History-aware reply."),
        repository
      });
      await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

      expect(repository.persisted[0]?.promptVersion).toBe("persona-reply-generate-v2");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("returns already completed without another provider call", async () => {
    const repository = createRepository({
      responseStatus: {
        sessionId: "session_1",
        userMessageId: "message_user_1",
        status: "completed",
        personaMessageId: "message_persona_existing",
        traceId: "trace_existing"
      }
    });
    const provider = createProvider("Should not be called.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository
    });

    await expect(orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" })).resolves.toEqual({
      status: "already_completed",
      sessionId: "session_1",
      userMessageId: "message_user_1",
      personaMessageId: "message_persona_existing",
      traceId: "trace_existing"
    });
    expect(provider.generatePersonaReply).not.toHaveBeenCalled();
    expect(repository.persisted).toEqual([]);
  });

  it("locks insufficient_profile when the required role_profile section is missing", async () => {
    // B2 narrowing: only the role_profile core section (or zero retrieval / a policy block) forces
    // insufficient_profile. This case previously marked decision_action missing; that domain now
    // degrades to answered, so the test targets the section that still refuses.
    const repository = createRepository();
    const provider = createProvider("I do not have enough profile memory to answer.", "suggest_more_conversation_import");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ missingSections: ["role_profile"] }),
      provider,
      repository
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({
        lockedReplyStatus: "insufficient_profile"
      })
    );
    expect(repository.persisted[0]?.replyStatus).toBe("insufficient_profile");
    expect(repository.persisted[0]?.toolCalls.find((toolCall) => toolCall.toolName === "assess_persona_reply_status")).toMatchObject({
      outputSummary: { status: "insufficient_profile", reasonCode: "missing_role_profile" }
    });
  });

  it("locks needs_clarification when deterministic ambiguity signals are present", async () => {
    const repository = createRepository({ userMessageText: "Which person should answer this?" });
    const provider = createProvider("Which target role should I use?", "ask_user_to_clarify");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({
        lockedReplyStatus: "needs_clarification"
      })
    );
    expect(repository.persisted[0]?.replyStatus).toBe("needs_clarification");
  });
});

// Creates a fake durable repository boundary for orchestrator tests.
function createRepository(input: {
  responseStatus?: Awaited<ReturnType<PersonaChatOrchestratorRepository["getPersonaChatResponseStatus"]>>;
  userMessageText?: string;
} = {}): PersonaChatOrchestratorRepository & { persisted: PersonaChatReplyPersistenceInput[] } {
  const persisted: PersonaChatReplyPersistenceInput[] = [];

  return {
    persisted,
    async getPersonaChatResponseStatus() {
      return input.responseStatus ?? { sessionId: "session_1", userMessageId: "message_user_1", status: "pending" };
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
            text: input.userMessageText ?? "How would Alice respond about planning?",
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
        trace: {
          id: "trace_1",
          replyStatus: persistenceInput.replyStatus
        }
      };
    }
  };
}

// Creates a fake profile reader that returns string ProfileBlocks.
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

// Creates a fake external provider boundary for orchestrator tests.
function createProvider(messageText: string, optionalActionHint?: "ask_user_to_clarify" | "suggest_more_conversation_import"): PersonaChatFinalReplyProvider {
  return {
    generatePersonaReply: vi.fn(async () => ({
      responseId: "resp_1",
      modelRef: "model_1",
      finalOutput: {
        messageText,
        ...(optionalActionHint === undefined ? {} : { optionalActionHint })
      },
      outputTextLength: messageText.length,
      redactedResponse: { outputTextLength: messageText.length },
      latencyMs: 12
    }))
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
