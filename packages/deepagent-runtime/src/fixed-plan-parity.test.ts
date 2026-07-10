// Characterization tests pinning the fixed retrieval strategy's exact ordered plan (tool surface
// v2). The fixed plan is the production circuit-breaker path behind PERSONA_CHAT_RUNTIME and the
// LangChain capability fallback; these tests fail on any drift in tool order, status decision, or
// final provider input shape. ADR-017 re-froze the ordered plan onto the v2 tool surface: a
// deterministic Voice-Core identity fetch precedes the loop, and the loop runs list_workspace_roles
// then the three degraded search_*_memory domains (role_profile/dialogue_style left the loop).
import { describe, expect, it } from "vitest";
import type { PersonaReplyGenerateInput } from "@persona-memory/contracts";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatOrchestratorRepository,
  type PersonaChatProfileReadToolReader,
  type PersonaChatReplyPersistenceInput
} from "./orchestrator";

// Deterministic clock so the worldview card's session-time line is reproducible.
const FIXED_NOW = () => new Date("2026-07-05T00:00:00.000Z");

describe("fixed retrieval plan characterization", () => {
  it("runs the exact ordered v2 plan and locks answered status", async () => {
    const repository = createRepository("How would Alice respond?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      now: FIXED_NOW
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    // Re-frozen ordered plan: identity fetch FIRST (outside the loop), then roles + the three
    // degraded search domains, then status assessment and final generation.
    expect(persisted.toolCalls.map((call) => `${call.toolName}:${call.status}`)).toEqual([
      "fetch_persona_identity:succeeded",
      "list_workspace_roles:succeeded",
      "search_relationship_memory:succeeded",
      "search_topic_memory:succeeded",
      "search_decision_memory:succeeded",
      "assess_persona_reply_status:succeeded",
      "generate_persona_reply:succeeded"
    ]);
    // The identity fetch is a profile_read row and precedes every retrieval row.
    expect(persisted.toolCalls[0]).toMatchObject({ toolName: "fetch_persona_identity", toolKind: "profile_read" });
    expect(persisted.replyStatus).toBe("answered");
    expect(persisted.strategy).toBe("fixed");
    expect(persisted.rounds).toBe(0);
    expect(persisted.stopReason).toBe("completed");
    // usedProfileBlockIds = identity card ids ∪ retrieval hit ids (identity first, deduplicated).
    expect(persisted.usedProfileBlockIds).toEqual(["block_role", "block_dialogue", "block_relationship", "block_topic", "block_decision"]);
    const statusCall = requireToolCall(persisted, "assess_persona_reply_status");
    expect(statusCall.outputSummary).toMatchObject({
      status: "answered",
      reasonCode: "ok_profile_context",
      signalSource: "regex_fallback"
    });
    // Status only ever saw the retrieval hits, never the identity card ids (signal isolation).
    expect(statusCall.outputSummary.profileBlockIds).toEqual(["block_relationship", "block_topic", "block_decision"]);
    expect(provider.inputs[0]).toMatchObject({
      lockedReplyStatus: "answered",
      historyBlocks: [],
      userMessage: "How would Alice respond?"
    });
    expect(provider.inputs[0]?.profileBlocks.map((block: string) => /section: (\S+)/u.exec(block)?.[1])).toEqual([
      "relationship_memory",
      "topic_memory",
      "decision_action"
    ]);
  });

  it("locks insufficient_profile before the loop when the role_profile core section is unavailable", async () => {
    const repository = createRepository("How would Alice respond?");
    const provider = createProvider();
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ missingIdentitySections: ["role_profile"] }),
      provider,
      repository,
      now: FIXED_NOW
    });

    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = requirePersisted(repository);
    // Revision (a): the core direct-fetch failure locks insufficient_profile BEFORE the loop, so a
    // failed identity fetch row is the only retrieval row — no list_workspace_roles or search rows.
    expect(persisted.toolCalls.map((call) => `${call.toolName}:${call.status}`)).toEqual([
      "fetch_persona_identity:failed",
      "assess_persona_reply_status:succeeded",
      "generate_persona_reply:succeeded"
    ]);
    expect(persisted.replyStatus).toBe("insufficient_profile");
    expect(persisted.usedProfileBlockIds).toEqual([]);
    expect(provider.inputs[0]).toMatchObject({ lockedReplyStatus: "insufficient_profile", profileBlocks: [] });
  });

  it("locks needs_clarification from the English ambiguity regex fallback", async () => {
    const repository = createRepository("Which target should reply here?");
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
      reasonCode: "ambiguous_target_role",
      clarificationSlot: "target_role",
      signalSource: "regex_fallback"
    });
  });
});

// Typed empty-section error mirroring the repository's PROFILE_SECTION_EMPTY duck-typed contract.
class FakeSectionEmptyError extends Error {
  readonly code = "PROFILE_SECTION_EMPTY";

  // Creates a fake empty-section error for a named search domain.
  constructor(domain: string) {
    super(`${domain} has no profile blocks`);
    this.name = "FakeSectionEmptyError";
  }
}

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

type IdentitySection = "role_profile" | "dialogue_style";
type SearchDomain = "relationship_memory" | "topic_memory" | "decision_action";

const searchBlockIdByDomain: Record<SearchDomain, string> = {
  relationship_memory: "block_relationship",
  topic_memory: "block_topic",
  decision_action: "block_decision"
};

// Creates a deterministic fake v2 profile reader boundary returning string blocks. Identity sections
// (role_profile/dialogue_style) are direct-fetched; the three memory domains flow through search.
function createProfileReader(
  input: {
    missingIdentitySections?: IdentitySection[];
    missingSearchDomains?: SearchDomain[];
    emptySearchDomains?: SearchDomain[];
  } = {}
): PersonaChatProfileReadToolReader {
  const missingIdentity = new Set(input.missingIdentitySections ?? []);
  const missingSearch = new Set(input.missingSearchDomains ?? []);
  const emptySearch = new Set(input.emptySearchDomains ?? []);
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
      if (missingIdentity.has(request.section as IdentitySection)) {
        throw new Error(`${request.section} missing`);
      }
      const blockId = request.section === "role_profile" ? "block_role" : "block_dialogue";
      return { profileBlock: profileBlock(blockId, request.section) };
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
