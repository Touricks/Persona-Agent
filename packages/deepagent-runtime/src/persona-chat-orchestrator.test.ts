// DeepAgent runtime tests for Persona Chat orchestration ordering and idempotency (tool surface v2).
import { describe, expect, it, vi } from "vitest";
import { DIALOGUE_SAMPLE_LABEL } from "@persona-memory/contracts";
import {
  PersonaChatOrchestrator,
  type PersonaChatFinalReplyProvider,
  type PersonaChatOrchestratorRepository,
  type PersonaChatProfileReadToolReader,
  type PersonaChatReplyPersistenceInput
} from "./index";

// Fixed identity-supply fixtures (087 W4): a nl-memory-note.v1 dialogue block carrying a recent-tone
// tier AND a verbatim 语感样本 section, plus one memory-index decision. Named constants keep the
// v3 rollback-arm byte-identity expectation (expectedLegacySupply) in lockstep with the fixtures.
const SAMPLE_RECENT_TONE = "表达直白接地气，未听懂时会直接说明";
const SAMPLE_EXPRESSION = "提问多用确认式反问对齐认知";
const SAMPLE_VERBATIM_1 = "哎，你好，能听得见吗？";
const SAMPLE_VERBATIM_2 = "理解，诶，所以听起来简化了输入，是吗？";
const FIXED_INDEX_DECISION = { subject: "AI导购迭代", summary: "采用真实badcase驱动的决策。它基于线上真实case。", importOrdinal: 1 };
// Legacy (gist-carrying) index line — the v3 rollback arm renders type + name + gist.
const FIXED_INDEX_DECISION_LINE = "- 决策情境「AI导购迭代」：采用真实badcase驱动的决策。";
// 095 (b): the v6 index renders name-only (type + name, no gist body).
const FIXED_INDEX_DECISION_NAME_LINE = "- 决策情境「AI导购迭代」";
// 095 (c): the exact L1 当前情境 anchor line pinned into the v6 worldview card.
const V6_CURRENT_SITUATION_LINE =
  "当前情境：一次刚刚开始的日常文字闲聊，没有预设议程；除非对方在本次对话中明确提出，不要进入任何工作、会议或面试等场景流程。";

// Deterministic clock so the worldview card's session-time line is reproducible.
const FIXED_NOW = () => new Date("2026-07-05T00:00:00.000Z");

describe("PersonaChatOrchestrator", () => {
  it("fetches identity, retrieves memory, locks status, calls provider, and persists one reply", async () => {
    const repository = createRepository();
    const provider = createProvider("Profile-grounded reply.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      now: FIXED_NOW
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
    // objectContaining tolerates the always-on personaIdentity field the provider input carries.
    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({
        lockedReplyStatus: "answered",
        profileBlocks: expect.arrayContaining([expect.stringContaining("section: relationship_memory")]),
        historyBlocks: [],
        userMessage: "How would Alice respond about planning?"
      })
    );
    expect(persisted?.replyStatus).toBe("answered");
    expect(persisted?.usedPersonaCommitIds).toEqual(["commit_1"]);
    expect(persisted?.usedProfileBlockIds).toEqual(
      expect.arrayContaining(["block_role", "block_dialogue", "block_relationship", "block_topic", "block_decision"])
    );
    // Re-frozen v2 ordered plan: identity fetch first, then roles + three degraded search domains.
    expect(persisted?.toolCalls.map((toolCall) => toolCall.toolName)).toEqual([
      "fetch_persona_identity",
      "list_workspace_roles",
      "search_relationship_memory",
      "search_topic_memory",
      "search_decision_memory",
      "assess_persona_reply_status",
      "generate_persona_reply"
    ]);
    expect(persisted?.toolCalls.at(-2)).toMatchObject({
      toolName: "assess_persona_reply_status",
      outputSummary: { status: "answered", reasonCode: "ok_profile_context" }
    });
    expect(persisted?.promptVersion).toBe("persona-reply-generate-v4");
  });

  it("persists the overridden v3 rollback-arm prompt version when AI_PROMPT_OVERRIDES switches the reply prompt", async () => {
    vi.stubEnv("AI_PROMPT_OVERRIDES", "persona.reply.generate.v1=prompt.persona.reply.generate.v3");
    try {
      const repository = createRepository();
      const orchestrator = new PersonaChatOrchestrator({
        profileReader: createProfileReader(),
        provider: createProvider("History-aware reply."),
        repository,
        now: FIXED_NOW
      });
      await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

      expect(repository.persisted[0]?.promptVersion).toBe("persona-reply-generate-v3");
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
      repository,
      now: FIXED_NOW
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

  it("locks insufficient_profile before the loop when the role_profile core section is unavailable", async () => {
    // ADR-017 revision (a): the Voice-Core direct fetch of role_profile fails, so the orchestrator
    // locks insufficient_profile BEFORE entering the retrieval loop. The persisted trace holds a
    // single failed fetch_persona_identity row and no loop tool rows; the provider is still called
    // exactly once with the locked status so the refusal reply is authored.
    const repository = createRepository();
    const provider = createProvider("I do not have enough profile memory to answer.", "suggest_more_conversation_import");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ missingIdentitySections: ["role_profile"] }),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    expect(provider.generatePersonaReply).toHaveBeenCalledTimes(1);
    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({
        lockedReplyStatus: "insufficient_profile"
      })
    );
    expect(repository.persisted[0]?.replyStatus).toBe("insufficient_profile");
    expect(repository.persisted[0]?.toolCalls.map((toolCall) => `${toolCall.toolName}:${toolCall.status}`)).toEqual([
      "fetch_persona_identity:failed",
      "assess_persona_reply_status:succeeded",
      "generate_persona_reply:succeeded"
    ]);
    expect(repository.persisted[0]?.toolCalls.find((toolCall) => toolCall.toolName === "assess_persona_reply_status")).toMatchObject({
      outputSummary: { status: "insufficient_profile", reasonCode: "missing_role_profile" }
    });
  });

  it("injects the current session's recent turns into the generation history blocks (PRD C4)", async () => {
    // The persona must see its own conversation: prior turns land as one deterministic
    // [HistoryBlock] in the provider input even when no history tool was called.
    const repository = createRepository({
      priorMessages: [
        { id: "message_user_0", sender: "user", text: "你还记得那场战斗吗？" },
        { id: "message_persona_0", sender: "assistant", text: "记得，那次他表现得勇敢而鲁莽。" }
      ]
    });
    const provider = createProvider("他后来走得更远了。");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const providerInput = vi.mocked(provider.generatePersonaReply).mock.calls[0]?.[0] as { historyBlocks: string[] };
    expect(providerInput.historyBlocks).toHaveLength(1);
    expect(providerInput.historyBlocks[0]).toContain("blockId: history:session_1:recent:limit:20");
    expect(providerInput.historyBlocks[0]).toContain("记得，那次他表现得勇敢而鲁莽。");
    expect(providerInput.historyBlocks[0]).not.toContain("How would Alice respond about planning?");
  });

  it("names the true interlocutor in the worldview card for self and roleplay sessions (E6 C2)", async () => {
    const selfRepository = createRepository({ interlocutorMode: "self", counterpartRole: { id: "role_me", displayName: "枫" } });
    const selfProvider = createProvider("Reply.");
    await new PersonaChatOrchestrator({ profileReader: createProfileReader(), provider: selfProvider, repository: selfRepository, now: FIXED_NOW }).generateReply({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_user_1"
    });
    const selfInput = vi.mocked(selfProvider.generatePersonaReply).mock.calls[0]?.[0] as { personaIdentity?: string };
    expect(selfInput.personaIdentity).toContain("对话者：你正在与「枫」文字交谈。");

    const roleplayRepository = createRepository({ interlocutorMode: "roleplay", counterpartRole: { id: "role_played", displayName: "李雷" } });
    const roleplayProvider = createProvider("Reply.");
    await new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider: roleplayProvider,
      repository: roleplayRepository,
      now: FIXED_NOW
    }).generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });
    const roleplayInput = vi.mocked(roleplayProvider.generatePersonaReply).mock.calls[0]?.[0] as { personaIdentity?: string };
    expect(roleplayInput.personaIdentity).toContain("对方正在扮演「李雷」");
    expect(roleplayInput.personaIdentity).toContain("对方并非本人");
  });

  it("supplies directed relationship memory for roleplay sessions and counts it as retrieval (E6)", async () => {
    const repository = createRepository({ interlocutorMode: "roleplay", counterpartRole: { id: "role_context", displayName: "李雷" } });
    const provider = createProvider("In-character reply.");
    const orchestrator = new PersonaChatOrchestrator({ profileReader: createProfileReader(), provider, repository, now: FIXED_NOW });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const persisted = repository.persisted[0];
    const directedIndex = persisted?.toolCalls.findIndex((toolCall) => toolCall.toolName === "directed_relationship_supply") ?? -1;
    expect(directedIndex).toBeGreaterThanOrEqual(0);
    expect(persisted?.toolCalls[directedIndex]).toMatchObject({
      toolKind: "profile_read",
      status: "succeeded",
      inputSummary: { counterpartRoleId: "role_context", mode: "roleplay" }
    });
    // Directed supply is retrieval: its block id enters BOTH usedProfileBlockIds and status inputs.
    expect(persisted?.usedProfileBlockIds).toContain("block_relationship");
    const statusCall = persisted?.toolCalls.find((toolCall) => toolCall.toolName === "assess_persona_reply_status");
    expect((statusCall?.outputSummary as { profileBlockIds?: string[] })?.profileBlockIds).toContain("block_relationship");
    const providerInput = vi.mocked(provider.generatePersonaReply).mock.calls[0]?.[0] as { profileBlocks: string[] };
    expect(providerInput.profileBlocks.some((block) => block.includes("section: relationship_memory"))).toBe(true);
  });

  it("locks needs_clarification when deterministic ambiguity signals are present", async () => {
    const repository = createRepository({ userMessageText: "Which person should answer this?" });
    const provider = createProvider("Which target role should I use?", "ask_user_to_clarify");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({
        lockedReplyStatus: "needs_clarification"
      })
    );
    expect(repository.persisted[0]?.replyStatus).toBe("needs_clarification");
  });

  it("isolates the status decision input from identity card ids while the trace records both", async () => {
    // Negative-space (ADR-017): the AssessPersonaReplyStatusInput only ever saw the retrieval hit
    // ids, never the identity card ids, so identity injection cannot flip the status decision. The
    // persisted trace, however, records identity AND retrieval ids as used for provenance.
    const repository = createRepository();
    const provider = createProvider("Profile-grounded reply.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });
    const persisted = repository.persisted[0];
    const statusCall = persisted?.toolCalls.find((toolCall) => toolCall.toolName === "assess_persona_reply_status");

    expect(statusCall?.outputSummary).toMatchObject({
      profileBlockIds: ["block_relationship", "block_topic", "block_decision"]
    });
    expect(statusCall?.outputSummary.profileBlockIds).not.toContain("block_role");
    expect(statusCall?.outputSummary.profileBlockIds).not.toContain("block_dialogue");
    expect(persisted?.usedProfileBlockIds).toEqual(["block_role", "block_dialogue", "block_relationship", "block_topic", "block_decision"]);
  });

  it("always supplies a non-empty personaIdentity with the identity and worldview cards in the provider input", async () => {
    // Negative-space (ADR-017): for a session with a commit the Voice-Core identity supply is
    // always-on, so the provider input carries a personaIdentity holding at least the identity card
    // (【身份卡片】) and the session worldview card (【会话世界观】).
    const repository = createRepository();
    const provider = createProvider("Identity-grounded reply.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader(),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({ personaIdentity: expect.stringContaining("【身份卡片】") })
    );
    expect(provider.generatePersonaReply).toHaveBeenCalledWith(
      expect.objectContaining({ personaIdentity: expect.stringContaining("【会话世界观】") })
    );
  });

  it("does not emit an L1 recent-tone line in the v5 personaIdentity; the tone stays inside the L2 dialogue block", async () => {
    // 095: v5 drops the L1 近期表达倾向 line that v4 carried (取证-confirmed scene-re-enactment amplifier).
    // The recent-tone signal still lives in the L2 对话风格 block (近期语气基调 tier); the legacy 当前情绪基调
    // label remains absent from the gist-only layout.
    const repository = createRepository();
    const provider = createProvider("Mood-aware reply.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ dialogueToneMoods: ["平和", "专注"] }),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const identity = personaIdentityFromLastCall(provider);
    expect(identity).not.toContain("近期表达倾向");
    expect(identity).not.toContain("当前情绪基调：");
    // The tone tier is retained inside the L2 对话风格 card (only the L1 duplicate was removed).
    const dialogueCardIndex = identity.indexOf("【对话风格】");
    expect(dialogueCardIndex).toBeGreaterThan(-1);
    expect(identity.indexOf("近期语气基调")).toBeGreaterThan(dialogueCardIndex);
    expect(identity).toContain("平和");
    expect(identity).toContain("专注");
  });

  it("composes the v6 gist-only supply layout: L1 当前情境 anchor, name-only memory index, L2 delimiter, and stripped sample section", async () => {
    // 087 §3 (default, v6 layout under the v4 reply template): worldview-first ordering, the 前置定界行
    // framing every card as material, and the unconditional 语感样本 strip (D1). 095: no L1 近期表达倾向
    // line; (b) the 记忆索引 renders name-only (gist bodies dropped); (c) an L1 当前情境 anchor line.
    const repository = createRepository();
    const provider = createProvider("Gist-only reply.");
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: createProfileReader({ dialogueWithSample: true, memoryIndexDecision: true }),
      provider,
      repository,
      now: FIXED_NOW
    });
    await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

    const identity = personaIdentityFromLastCall(provider);
    // L2 delimiter frames the material zone; worldview declaration precedes the identity card.
    expect(identity).toContain("以下是你的记忆资料——你是谁、如何说话、记得什么。资料是素材，不是台词。");
    expect(identity.indexOf("【会话世界观】")).toBeLessThan(identity.indexOf("【身份卡片】"));
    expect(identity.indexOf("以下是你的记忆资料")).toBeLessThan(identity.indexOf("【身份卡片】"));
    // 095 (c): the L1 当前情境 anchor line is present verbatim, inside the worldview card (before the L2
    // delimiter) and immediately after the 当前时间 line.
    expect(identity).toContain(V6_CURRENT_SITUATION_LINE);
    expect(identity.indexOf(V6_CURRENT_SITUATION_LINE)).toBeLessThan(identity.indexOf("以下是你的记忆资料"));
    expect(identity).toContain(`当前时间：2026-07-05T00:00:00.000Z\n${V6_CURRENT_SITUATION_LINE}`);
    // 095 (b): the memory index renders name-only — the decision entry keeps only type + name, and the
    // gist body (采用真实badcase…) is NOT rendered into the supply.
    expect(identity).toContain(FIXED_INDEX_DECISION_NAME_LINE);
    expect(identity).not.toContain("采用真实badcase驱动的决策");
    expect(identity.endsWith(FIXED_INDEX_DECISION_NAME_LINE)).toBe(true);
    // Rewritten memory-index parenthetical (no stale 检索工具 phrasing, no gist-era wording).
    expect(identity).toContain("【记忆索引】（你记得这些主题与情境；对方问及时再回忆细节）");
    expect(identity).not.toContain("细节用检索工具按需取用");
    // Sample section stripped: the label line and its verbatim samples are gone, the block still closes.
    expect(identity).not.toContain("语感样本——模仿其节奏与用词习惯，禁止逐字照搬");
    expect(identity).not.toContain("哎，你好，能听得见吗？");
    expect(identity).toContain("【对话风格】");
    expect(identity).toContain("[/ProfileBlock]");

    const identityCall = repository.persisted[0]?.toolCalls.find((call) => call.toolName === "fetch_persona_identity");
    expect(identityCall?.outputSummary.identityComposeVersion).toBe("compose-persona-supply.v6");
    expect(identityCall?.outputSummary.sampleSectionStripped).toBe(true);
    // identityLength is the delivered (post-strip) supply length.
    expect(identityCall?.outputSummary.identityLength).toBe(personaIdentityFromLastCall(provider).length);
  });

  it("renders the byte-identical legacy layout with the sample section intact under the v3 rollback arm", async () => {
    // 087 §3 P3 rollback contract: AI_PROMPT_OVERRIDES → v3 selects the pre-087 layout, byte-for-byte
    // identical to the archived composePersonaIdentity output, and does NOT strip the sample section.
    vi.stubEnv("AI_PROMPT_OVERRIDES", "persona.reply.generate.v1=prompt.persona.reply.generate.v3");
    try {
      const repository = createRepository();
      const provider = createProvider("Rollback reply.");
      const orchestrator = new PersonaChatOrchestrator({
        profileReader: createProfileReader({ dialogueWithSample: true, memoryIndexDecision: true }),
        provider,
        repository,
        now: FIXED_NOW
      });
      await orchestrator.generateReply({ workspaceId: "workspace_1", sessionId: "session_1", userMessageId: "message_user_1" });

      const identity = personaIdentityFromLastCall(provider);
      // Byte-identical pin of the legacy layout for the fixed fixtures (identity card first, legacy
      // 当前情绪基调 label, verbatim sample section, legacy memory-index parenthetical, no delimiter).
      expect(identity).toBe(expectedLegacySupply());
      expect(identity).toContain("语感样本——模仿其节奏与用词习惯，禁止逐字照搬");
      expect(identity).toContain("哎，你好，能听得见吗？");
      expect(identity).not.toContain("以下是你的记忆资料");
      // 095 no-regression on the legacy arm: the memory index still carries its gist body, and neither
      // the v6 name-only index nor the v6 当前情境 anchor leaked into the byte-identical rollback layout.
      expect(identity).toContain(FIXED_INDEX_DECISION_LINE);
      expect(identity).not.toContain(V6_CURRENT_SITUATION_LINE);

      const identityCall = repository.persisted[0]?.toolCalls.find((call) => call.toolName === "fetch_persona_identity");
      expect(identityCall?.outputSummary.identityComposeVersion).toBe("compose-persona-identity.v1");
      expect(identityCall?.outputSummary.sampleSectionStripped).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

// Creates a fake durable repository boundary for orchestrator tests.
function createRepository(input: {
  responseStatus?: Awaited<ReturnType<PersonaChatOrchestratorRepository["getPersonaChatResponseStatus"]>>;
  userMessageText?: string;
  priorMessages?: Array<{ id: string; sender: "user" | "assistant"; text: string }>;
  interlocutorMode?: "self" | "roleplay";
  counterpartRole?: { id: string; displayName: string };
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
        ...(input.counterpartRole === undefined ? {} : { counterpartRole: input.counterpartRole }),
        session: {
          id: "session_1",
          workspaceId: "workspace_1",
          personaAgentId: "persona_agent_1",
          targetRoleId: "role_target",
          ...(input.interlocutorMode === undefined ? {} : { interlocutorMode: input.interlocutorMode }),
          ...(input.counterpartRole === undefined ? {} : { counterpartRoleId: input.counterpartRole.id }),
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
      const now = "2026-07-01T00:00:00.000Z";
      const prior = (input.priorMessages ?? []).map((message) => ({
        id: message.id,
        sessionId: "session_1",
        sender: message.sender,
        channel: "chat" as const,
        content: { kind: "text" as const, text: message.text },
        createdAt: now
      }));
      return {
        messages: [
          ...prior,
          {
            id: "message_user_1",
            sessionId: "session_1",
            sender: "user" as const,
            channel: "chat" as const,
            content: { kind: "text" as const, text: input.userMessageText ?? "How would Alice respond about planning?" },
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
        trace: {
          id: "trace_1",
          replyStatus: persistenceInput.replyStatus
        }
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

// Creates a fake v2 profile reader that returns string ProfileBlocks and can withhold identity
// sections, degrade search domains, or embed a recent-tone tier in the dialogue block.
function createProfileReader(
  input: {
    missingIdentitySections?: IdentitySection[];
    missingSearchDomains?: SearchDomain[];
    dialogueToneMoods?: string[];
    dialogueWithSample?: boolean;
    memoryIndexDecision?: boolean;
  } = {}
): PersonaChatProfileReadToolReader {
  const missingIdentity = new Set(input.missingIdentitySections ?? []);
  const missingSearch = new Set(input.missingSearchDomains ?? []);
  const toneMoods = input.dialogueToneMoods ?? [];
  const search = async (domain: SearchDomain) => {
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
      if (request.section === "dialogue_style" && input.dialogueWithSample === true) {
        return { profileBlock: dialogueStyleBlockWithSample("block_dialogue") };
      }
      if (request.section === "dialogue_style" && toneMoods.length > 0) {
        return { profileBlock: dialogueStyleBlockWithMood("block_dialogue", toneMoods) };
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
      if (input.memoryIndexDecision === true) {
        return { relationships: [], topics: [], decisions: [FIXED_INDEX_DECISION] };
      }
      return { relationships: [], topics: [], decisions: [] };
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

// Builds a dialogue_style block carrying a 近期语气基调 recent-tone tier (ADR-019 B2 Voice-Core mood).
function dialogueStyleBlockWithMood(blockId: string, moods: string[]): string {
  return [
    "[ProfileBlock]",
    `blockId: ${blockId}`,
    "workspace: workspace_1",
    "role: role_target",
    "commit: commit_1",
    "section: dialogue_style",
    "content:",
    "- Uses concise planning language.",
    "近期语气基调",
    ...moods.map((mood) => `- ${mood}`),
    "[/ProfileBlock]"
  ].join("\n");
}

// Builds a nl-memory-note.v1 dialogue_style block carrying a recent-tone tier AND a verbatim 语感样本
// section (frozen DIALOGUE_SAMPLE_LABEL line). Exercises both the recent-tone derivation and the v4
// read-time sample strip; the v3 rollback arm renders it verbatim.
function dialogueStyleBlockWithSample(blockId: string): string {
  return [
    "[ProfileBlock]",
    `blockId: ${blockId}`,
    "workspace: workspace_1",
    "role: role_target",
    "commit: commit_1",
    "section: dialogue_style",
    "content:",
    "风格概要：语气亲和放松，口语化自然。",
    "近期语气基调（最近一次构建观察到，当前情绪倾向优先参考）：",
    `- ${SAMPLE_RECENT_TONE}`,
    "表达习惯：",
    `- ${SAMPLE_EXPRESSION}`,
    DIALOGUE_SAMPLE_LABEL,
    `- ${SAMPLE_VERBATIM_1}`,
    `- ${SAMPLE_VERBATIM_2}`,
    "[/ProfileBlock]"
  ].join("\n");
}

// Extracts the personaIdentity supply string the provider was called with on the last invocation.
function personaIdentityFromLastCall(provider: PersonaChatFinalReplyProvider): string {
  const calls = vi.mocked(provider.generatePersonaReply).mock.calls;
  return calls.at(-1)?.[0]?.personaIdentity ?? "";
}

// The exact byte-identical pre-087 (legacy) supply for the { dialogueWithSample, memoryIndexDecision }
// fixtures: identity card first, worldview with the legacy 当前情绪基调 label, the dialogue block
// rendered verbatim (sample section intact), and the legacy 【记忆索引】 parenthetical. Pins that the
// v3 rollback arm did not drift from the archived composePersonaIdentity output.
function expectedLegacySupply(): string {
  return [
    "【身份卡片】",
    profileBlock("block_role", "role_profile"),
    "",
    "【会话世界观】",
    "你正以「Alice」本人的身份，通过文字与人聊天。",
    "对话者：你正在与一位用户文字交谈。",
    "当前时间：2026-07-05T00:00:00.000Z",
    `当前情绪基调：${SAMPLE_RECENT_TONE}`,
    "",
    "【对话风格】",
    dialogueStyleBlockWithSample("block_dialogue"),
    "",
    "【记忆索引】（你知道自己记得这些；细节用检索工具按需取用，不要主动铺陈）",
    FIXED_INDEX_DECISION_LINE
  ].join("\n");
}
