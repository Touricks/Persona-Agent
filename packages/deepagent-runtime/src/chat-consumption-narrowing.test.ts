// Tests for B2 chat consumption narrowing under tool surface v2: partial persona versions stay
// conversational, insufficient_profile is reserved for a missing/empty role_profile core section
// (decided by the pre-loop Voice-Core identity fetch), empty search domains never enter
// missingProfileSignals, a greeting turn with zero retrieval hits locks a voice-only answered
// state, and Chinese ambiguity is detected on the regex_fallback path.
import { describe, expect, it } from "vitest";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatOrchestratorRepository,
  type PersonaChatProfileReadToolReader,
  type PersonaChatReplyPersistenceInput
} from "./index";

type IdentitySection = "role_profile" | "dialogue_style";
type SearchDomain = "relationship_memory" | "topic_memory" | "decision_action";

describe("chat consumption narrowing", () => {
  it("answers with a degradation note when a non-core search domain is empty (image2 scenario)", async () => {
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptySearchDomains: ["decision_action"] }),
      provider,
      repository,
      now: FIXED_NOW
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
    // The empty search domain still records a succeeded read row, not a failure.
    const emptyRead = persisted.toolCalls.find(
      (call) => call.toolName === "search_decision_memory" && call.outputSummary.emptySection === true
    );
    expect(emptyRead?.status).toBe("succeeded");
    // Only present search domains reach the final provider input (identity travels separately).
    expect(provider.inputs[0]?.profileBlocks.map((block) => /section: (\S+)/u.exec(block)?.[1])).toEqual([
      "relationship_memory",
      "topic_memory"
    ]);
  });

  it("locks insufficient_profile before the loop when the role_profile section is empty", async () => {
    // ADR-017 revision (a): an empty role_profile fails the Voice-Core direct fetch, so the core
    // miss is decided BEFORE the loop. No loop tool rows are recorded.
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptyIdentitySections: ["role_profile"] }),
      provider,
      repository,
      now: FIXED_NOW
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("insufficient_profile");
    expect(persisted.toolCalls.map((call) => `${call.toolName}:${call.status}`)).toEqual([
      "fetch_persona_identity:failed",
      "assess_persona_reply_status:succeeded",
      "generate_persona_reply:succeeded"
    ]);
    expect(requireToolCall(persisted, "assess_persona_reply_status").outputSummary).toMatchObject({
      status: "insufficient_profile",
      reasonCode: "missing_role_profile",
      emptySections: ["role_profile"]
    });
  });

  it("does not push empty search domains into missing-profile signals", async () => {
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptySearchDomains: ["topic_memory", "decision_action"] }),
      provider,
      repository,
      now: FIXED_NOW
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("answered");
    const statusCall = requireToolCall(persisted, "assess_persona_reply_status");
    expect(statusCall.inputSummary).toMatchObject({ missingProfileSignalCount: 0, emptySectionCount: 2 });
    expect(persisted.toolCalls.filter((call) => call.status === "failed")).toEqual([]);
  });

  it("locks answered/ok_profile_context for a greeting turn with zero retrieval hits", async () => {
    // Negative-space (ADR-017 revision b): all three memory domains are empty but role_profile is
    // present. A 寒暄轮 with zero retrieval hits is voice-only answered, never insufficient.
    const repository = createRepository("你好，好久不见");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ emptySearchDomains: ["relationship_memory", "topic_memory", "decision_action"] }),
      provider,
      repository,
      now: FIXED_NOW
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    expect(persisted.replyStatus).toBe("answered");
    expect(requireToolCall(persisted, "assess_persona_reply_status").outputSummary).toMatchObject({
      status: "answered",
      reasonCode: "ok_profile_context",
      emptySections: ["relationship_memory", "topic_memory", "decision_action"]
    });
    // Zero retrieval hits: the provider still generates from identity alone (no evidence blocks).
    expect(provider.inputs[0]?.profileBlocks).toEqual([]);
  });

  it("degrades a non-core search domain read failure to answered instead of refusing", async () => {
    // A decision_action search failure (generic error) with role_profile present no longer forces a
    // refusal after B2 narrowing.
    const repository = createRepository("How would Alice respond about planning?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ missingSearchDomains: ["decision_action"] }),
      provider,
      repository,
      now: FIXED_NOW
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
      repository,
      now: FIXED_NOW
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
});

// Deterministic clock so the worldview card's session-time line is reproducible.
const FIXED_NOW = () => new Date("2026-07-05T00:00:00.000Z");

// Typed empty-section error mirroring the repository's PROFILE_SECTION_EMPTY duck-typed contract.
class FakeSectionEmptyError extends Error {
  readonly code = "PROFILE_SECTION_EMPTY";

  // Creates a fake empty-section error for a named section or search domain.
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
            sender: "user" as const,
            channel: "chat" as const,
            content: { kind: "text" as const, text: userMessageText },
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
          sender: "assistant" as const,
          channel: "chat" as const,
          content: { kind: "text" as const, text: persistenceInput.personaMessageText },
          replyStatus: persistenceInput.replyStatus,
          createdAt: "2026-07-01T00:00:00.000Z"
        },
        trace: { id: "trace_1", replyStatus: persistenceInput.replyStatus }
      };
    }
  };
}

const searchBlockIdByDomain: Record<SearchDomain, string> = {
  relationship_memory: "block_relationship",
  topic_memory: "block_topic",
  decision_action: "block_decision"
};

// Creates a fake v2 profile reader that can withhold or empty identity sections and search domains.
function createProfileReader(
  input: {
    emptyIdentitySections?: IdentitySection[];
    missingIdentitySections?: IdentitySection[];
    emptySearchDomains?: SearchDomain[];
    missingSearchDomains?: SearchDomain[];
  } = {}
): PersonaChatProfileReadToolReader {
  const emptyIdentity = new Set(input.emptyIdentitySections ?? []);
  const missingIdentity = new Set(input.missingIdentitySections ?? []);
  const emptySearch = new Set(input.emptySearchDomains ?? []);
  const missingSearch = new Set(input.missingSearchDomains ?? []);
  const search = async (domain: SearchDomain) => {
    if (emptySearch.has(domain)) {
      throw new FakeSectionEmptyError(domain);
    }
    if (missingSearch.has(domain)) {
      throw new Error(`${domain} missing`);
    }
    return { profileBlock: profileBlock(searchBlockIdByDomain[domain], domain) };
  };
  return {
    async listWorkspaceRoles() {
      return { profileBlock: "[WorkspaceRoles]\nroles:\n- roleId: role_target; displayName: Alice; profileClass: target\n[/WorkspaceRoles]" };
    },
    async getRoleProfileBlock(request) {
      const section = request.section as IdentitySection;
      if (emptyIdentity.has(section)) {
        throw new FakeSectionEmptyError(section);
      }
      if (missingIdentity.has(section)) {
        throw new Error(`${section} missing`);
      }
      const blockId = section === "role_profile" ? "block_role" : "block_dialogue";
      return { profileBlock: profileBlock(blockId, section) };
    },
    async searchRelationshipMemory() {
      return search("relationship_memory");
    },
    async searchTopicMemory() {
      return search("topic_memory");
    },
    async searchDecisionMemory() {
      return search("decision_action");
    },
    async listHistorySessions() {
      return { profileBlock: "[HistorySessions]\nsessions:\n- sessionId: session_prev\n[/HistorySessions]" };
    },
    async getHistoryMessages() {
      return { profileBlock: "[HistoryBlock]\nblockId: history_1\n[/HistoryBlock]" };
    },
    async readMemoryIndex() {
      return { relationships: [], topics: [], decisions: [] };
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
