// DeepAgent runtime bindings for Persona Chat profile read tool surfaces.
import {
  DIALOGUE_SAMPLE_LABEL,
  assessPersonaReplyStatusInputSchema,
  getHistoryMessagesInputSchema,
  listHistorySessionsInputSchema,
  listWorkspaceRolesToolInputSchema,
  personaChatFinalOutputSchema,
  personaChatMessageListResponseSchema,
  personaChatResponseStatusSchema,
  personaChatSessionDetailResponseSchema,
  personaReplyGenerateInputSchema,
  profileReadToolOutputSchema,
  replyStatusDecisionSchema,
  searchDecisionMemoryInputSchema,
  searchRelationshipMemoryInputSchema,
  searchTopicMemoryInputSchema,
  type AssessPersonaReplyStatusInput,
  type GetHistoryMessagesInput,
  type GetRoleProfileBlockInput,
  type ListHistorySessionsInput,
  type ListWorkspaceRolesToolInput,
  type PersonaChatFinalOutput,
  personaChatMessageText,
  type PersonaChatMessage,
  type PersonaChatMessageListResponse,
  type PersonaChatResponseStatus,
  type PersonaChatSessionDetailResponse,
  type PersonaReplyGenerateInput,
  type PersonaReplyStatus,
  type ProfileReadToolOutput,
  type ProfileSection,
  type ReplyStatusDecision,
  type ReplyStatusReasonCode,
  type SearchDecisionMemoryInput,
  type SearchRelationshipMemoryInput,
  type SearchTopicMemoryInput
} from "@persona-memory/contracts";
import { getDeepAgentConfig, resolveActivePrompt, getToolSurface, type ProviderPromptTemplateEntry, type SurfaceId, type ToolSurfaceEntry } from "@persona-memory/ai";
import { runLangChainRetrieval, type PersonaChatLangChainModel } from "./langchain/agent";
import type { PersonaChatLoopMessageInput } from "./langchain/message-bridge";
import type { PersonaChatAgentRunSummary } from "./langchain/trace-bridge";

// ADR-017 tool surface v2: the retrieval-loop read tools are exactly these six (plus the
// emit_persona_reply_signals policy exit = the seven-tool whitelist). role_profile/dialogue_style
// direct reads left the tool surface — the orchestrator fetches them deterministically before the
// loop through the reader's getRoleProfileBlock, which is NOT a loop tool anymore.
export const personaChatProfileReadToolNames = [
  "list_workspace_roles",
  "search_relationship_memory",
  "search_topic_memory",
  "search_decision_memory",
  "list_history_sessions",
  "get_history_messages"
] as const;

export type PersonaChatProfileReadToolName = (typeof personaChatProfileReadToolNames)[number];

// One deterministic memory-index read for the Voice-Core third card (counterpart one-liners plus
// topic/decision key summaries). Structural interface so deepagent-runtime stays db-free.
export type PersonaChatMemoryIndexRead = Readonly<{
  relationships: ReadonlyArray<{ counterpartRoleId: string; counterpartDisplayName: string; currentSummary: string }>;
  topics: ReadonlyArray<{ topicKey: string; currentSummary: string }>;
  decisions: ReadonlyArray<{ subject: string; summary: string; importOrdinal: number }>;
}>;

export type PersonaChatProfileReadToolReader = Readonly<{
  listWorkspaceRoles(input: ListWorkspaceRolesToolInput): Promise<ProfileReadToolOutput>;
  getRoleProfileBlock(input: GetRoleProfileBlockInput): Promise<ProfileReadToolOutput>;
  searchRelationshipMemory(input: SearchRelationshipMemoryInput): Promise<ProfileReadToolOutput>;
  searchTopicMemory(input: SearchTopicMemoryInput): Promise<ProfileReadToolOutput>;
  searchDecisionMemory(input: SearchDecisionMemoryInput): Promise<ProfileReadToolOutput>;
  listHistorySessions(input: ListHistorySessionsInput & { excludeSessionId?: string }): Promise<ProfileReadToolOutput>;
  getHistoryMessages(input: GetHistoryMessagesInput & { targetRoleId: string }): Promise<ProfileReadToolOutput>;
  readMemoryIndex(workspaceId: string, targetRoleId: string, personaCommitId: string): Promise<PersonaChatMemoryIndexRead>;
}>;

export type PersonaChatProfileReadTool = Readonly<{
  name: PersonaChatProfileReadToolName;
  surfaceId: SurfaceId;
  surface: ToolSurfaceEntry;
  call(input: unknown): Promise<ProfileReadToolOutput>;
}>;

export type PersonaReplyStatusToolCall = Readonly<{
  toolName: "assess_persona_reply_status";
  surfaceId: "persona.reply_status.assess.v1";
  surface: ToolSurfaceEntry;
  decision: ReplyStatusDecision;
}>;

export type BuildPersonaReplyGenerateInput = Readonly<{
  statusToolCall?: PersonaReplyStatusToolCall;
  profileBlocks: readonly string[];
  historyBlocks?: readonly string[];
  userMessage: string;
  // ADR-017 Voice-Core identity supply; forwarded verbatim into the provider contract.
  personaIdentity?: string;
}>;

export type PersonaChatRuntime = "fixed" | "langchain";

export type PersonaChatOrchestratorRepository = Readonly<{
  getPersonaChatSessionDetail(input: { workspaceId: string; sessionId: string }): Promise<PersonaChatSessionDetailResponse>;
  getPersonaChatResponseStatus(input: { workspaceId: string; sessionId: string; userMessageId: string }): Promise<PersonaChatResponseStatus>;
  listPersonaChatMessages(input: { workspaceId: string; sessionId: string }): Promise<PersonaChatMessageListResponse>;
  recordPersonaChatReplyForUserMessage(input: PersonaChatReplyPersistenceInput): Promise<PersonaChatReplyPersistenceResult>;
}>;

export type PersonaChatFinalReplyProvider = Readonly<{
  generatePersonaReply(input: PersonaReplyGenerateInput): Promise<PersonaChatFinalReplyProviderResponse>;
}>;

export interface PersonaChatFinalReplyProviderResponse {
  responseId: string | null;
  modelRef: string;
  finalOutput: PersonaChatFinalOutput;
  outputTextLength: number;
  redactedResponse: Record<string, unknown>;
  tokenUsage?: Record<string, unknown>;
  latencyMs: number;
}

export interface PersonaChatReplyPersistenceToolCallInput {
  toolName: string;
  toolKind: "profile_read" | "reply_status" | "workflow_control" | "trace";
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  status: "started" | "succeeded" | "rejected" | "failed";
}

export interface PersonaChatReplyPersistenceInput {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  personaMessageText: string;
  targetRoleIds: string[];
  usedPersonaCommitIds: string[];
  usedProfileBlockIds: string[];
  toolCalls: PersonaChatReplyPersistenceToolCallInput[];
  // D3: retrieval-loop intermediate turns persisted as trace-channel message rows in the same
  // transaction as the final reply. Empty for the fixed plan (no conversational tool rounds).
  loopMessages?: PersonaChatLoopMessageInput[];
  replyStatus: PersonaReplyStatus;
  strategy?: "fixed" | "langchain";
  fallbackReason?: string;
  rounds?: number;
  stopReason?: "completed" | "max_rounds" | "fallback" | "already_completed";
  modelRef?: string;
  promptVersion: string;
  policyVersion: string;
}

export interface PersonaChatReplyPersistenceResult {
  status: "created" | "already_completed";
  personaMessage: PersonaChatMessage;
  trace: { id: string; replyStatus: PersonaReplyStatus };
}

export interface PersonaChatOrchestratorResult {
  status: "completed" | "already_completed";
  sessionId: string;
  userMessageId: string;
  personaMessageId?: string;
  traceId?: string;
  replyStatus?: PersonaReplyStatus;
}

export interface PersonaChatOrchestratorInput {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
}

const profileReadToolSurfaceIds = {
  list_workspace_roles: "profile.read.workspace_roles.v1",
  search_relationship_memory: "profile.search.relationship_memory.v1",
  search_topic_memory: "profile.search.topic_memory.v1",
  search_decision_memory: "profile.search.decision_memory.v1",
  list_history_sessions: "persona.chat_sessions.list.v1",
  get_history_messages: "persona.chat_messages.read.v1"
} as const satisfies Record<PersonaChatProfileReadToolName, SurfaceId>;

// Voice-Core identity sections fetched deterministically before the loop (P7 L1).
const identitySections = ["role_profile", "dialogue_style"] as const;
// Combined memory-index card cap (PRD §4 C3 initial value; E4 may tune it).
const MEMORY_INDEX_CAP = 30;
// The three degraded search domains executed by the rewritten fixed plan (ADR-017 v2).
const fixedPlanSearchTools = [
  { toolName: "search_relationship_memory", section: "relationship_memory", missingSignal: "relationship memory is missing" },
  { toolName: "search_topic_memory", section: "topic_memory", missingSignal: "topic memory is missing" },
  { toolName: "search_decision_memory", section: "decision_action", missingSignal: "decision memory is missing" }
] as const;

export class PersonaChatOrchestrator {
  private readonly profileReadTools: readonly PersonaChatProfileReadTool[];
  private readonly profileReader: PersonaChatProfileReadToolReader;
  private readonly provider: PersonaChatFinalReplyProvider;
  private readonly repository: PersonaChatOrchestratorRepository;
  private readonly runtime: PersonaChatRuntime;
  private readonly langchainModel: PersonaChatLangChainModel | undefined;
  private readonly now: () => Date;

  // Creates a Persona Chat orchestrator from durable repositories and provider boundaries. `now`
  // feeds only the worldview card's session-time line (injectable for deterministic tests).
  constructor(input: {
    profileReader: PersonaChatProfileReadToolReader;
    provider: PersonaChatFinalReplyProvider;
    repository: PersonaChatOrchestratorRepository;
    runtime?: PersonaChatRuntime;
    langchainModel?: PersonaChatLangChainModel;
    now?: () => Date;
  }) {
    this.profileReadTools = createPersonaChatProfileReadTools(input.profileReader);
    this.profileReader = input.profileReader;
    this.provider = input.provider;
    this.repository = input.repository;
    this.runtime = input.runtime ?? "fixed";
    this.langchainModel = input.langchainModel;
    this.now = input.now ?? (() => new Date());
  }

  // Generates or returns an existing Persona Agent reply for one persisted user message.
  async generateReply(input: PersonaChatOrchestratorInput): Promise<PersonaChatOrchestratorResult> {
    const existingStatus = personaChatResponseStatusSchema.parse(await this.repository.getPersonaChatResponseStatus(input));
    if (existingStatus.status === "completed") {
      return {
        status: "already_completed",
        sessionId: input.sessionId,
        userMessageId: input.userMessageId,
        ...(existingStatus.personaMessageId === undefined ? {} : { personaMessageId: existingStatus.personaMessageId }),
        ...(existingStatus.traceId === undefined ? {} : { traceId: existingStatus.traceId })
      };
    }

    const detail = personaChatSessionDetailResponseSchema.parse(await this.repository.getPersonaChatSessionDetail(input));
    const messages = personaChatMessageListResponseSchema.parse(await this.repository.listPersonaChatMessages(input));
    const userMessage = requireUserMessage(messages.messages, input.userMessageId);
    const userMessageText = requireUserMessageText(userMessage);
    const resolvedCommitId = resolveChatCommitId(detail);
    // 087 §3 P3: resolve the active reply prompt BEFORE identity composition so the supply layout is
    // a pure function of the bound template version. v4 → gist-only new layout (§3 L1/L2, dialogue
    // sample section stripped); every earlier version → the byte-identical legacy layout (the sole
    // rollback arm's contract). The same resolved prompt records promptVersion/policyVersion below.
    const replyPrompt = requirePersonaReplyPrompt();
    const identityComposeVersion: IdentityComposeVersion =
      replyPrompt.promptVersion === "persona-reply-generate-v4" ? "compose-persona-supply.v6" : "compose-persona-identity.v1";
    // ADR-017 Voice-Core: deterministic identity fetch BEFORE the retrieval loop. A core
    // (role_profile) failure locks insufficient_profile without entering the loop; the loop only
    // ever retrieves memory, never identity.
    const identity = await this.fetchPersonaIdentity({
      workspaceId: input.workspaceId,
      targetRoleId: detail.session.targetRoleId,
      targetRoleDisplayName: detail.targetRole.displayName,
      identityComposeVersion,
      ...(resolvedCommitId === undefined ? {} : { personaCommitId: resolvedCommitId }),
      // E6 (PRD §4 C2): the worldview card names the true interlocutor once the session carries it.
      ...(detail.session.interlocutorMode === undefined ? {} : { interlocutorMode: detail.session.interlocutorMode }),
      ...(detail.counterpartRole === undefined ? {} : { counterpartDisplayName: detail.counterpartRole.displayName })
    });
    const retrieval = identity.coreUnavailable
      ? emptyRetrievalForCoreMiss()
      : await this.retrieveForRuntime({
          workspaceId: input.workspaceId,
          sessionId: input.sessionId,
          userMessageId: input.userMessageId,
          targetRoleId: detail.session.targetRoleId,
          ...(resolvedCommitId === undefined ? {} : { personaCommitId: resolvedCommitId }),
          userMessageText: userMessageText,
          recentMessages: messages.messages
        });
    // E6 (ADR-003 A1 roleplay read enhancement): once the counterpart identity is bound to a
    // roleplay session, the persona's relationship memory for that counterpart is supplied
    // deterministically (read-only boost; zero writes). The block counts as retrieval supply, so
    // its ids DO enter the status decision inputs — unlike identity cards.
    if (
      !identity.coreUnavailable &&
      detail.session.interlocutorMode === "roleplay" &&
      detail.session.counterpartRoleId !== undefined &&
      resolvedCommitId !== undefined
    ) {
      const directed = await this.fetchDirectedRelationshipSupply({
        workspaceId: input.workspaceId,
        targetRoleId: detail.session.targetRoleId,
        personaCommitId: resolvedCommitId,
        counterpartRoleId: detail.session.counterpartRoleId,
        query: userMessageText
      });
      retrieval.toolCalls.unshift(directed.toolCall);
      if (directed.profileBlock !== undefined) {
        const alreadyRetrieved = directed.blockIds.every((id) => retrieval.profileBlockIds.includes(id));
        if (!alreadyRetrieved) {
          retrieval.profileBlocks.unshift(directed.profileBlock);
          retrieval.profileBlockIds = [...new Set([...directed.blockIds, ...retrieval.profileBlockIds])];
        }
      }
    }
    const statusToolCall = assessPersonaReplyStatus({
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      resolvedRoleIds: [detail.session.targetRoleId],
      retrievedProfileBlockIds: retrieval.profileBlockIds,
      questionOrMessage: userMessageText,
      ambiguitySignals: retrieval.ambiguitySignals,
      missingProfileSignals: retrieval.missingProfileSignals,
      emptySections: retrieval.emptySections
    }, retrieval.signalSource);
    // PRD §4 C4: the current session's recent turns are ALWAYS injected into the generation input
    // as a deterministic history block (the loop prompt sees them too, but the final provider call
    // previously only received tool-fetched history — a persona must see its own conversation).
    const recentHistoryBlock = composeRecentHistoryBlock(input.sessionId, messages.messages, input.userMessageId);
    const finalInput = buildPersonaReplyGenerateInput({
      statusToolCall,
      profileBlocks: retrieval.profileBlocks,
      historyBlocks: [...(recentHistoryBlock === undefined ? [] : [recentHistoryBlock]), ...retrieval.historyBlocks].slice(0, 20),
      userMessage: userMessageText,
      ...(identity.personaIdentity === undefined ? {} : { personaIdentity: identity.personaIdentity })
    });
    const providerResult = await this.provider.generatePersonaReply(finalInput);
    const finalOutput = parsePersonaChatFinalOutput(providerResult.finalOutput);
    validateFinalReplyOutput(finalOutput);
    const persistence = await this.repository.recordPersonaChatReplyForUserMessage({
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      personaMessageText: finalOutput.messageText,
      targetRoleIds: [detail.session.targetRoleId],
      usedPersonaCommitIds: resolvedCommitId === undefined ? [] : [resolvedCommitId],
      // Trace truthfulness (ADR-017): identity card block ids are recorded as used, while the
      // status decision above only ever saw retrieval.profileBlockIds (signal isolation).
      usedProfileBlockIds: [...new Set([...identity.profileBlockIds, ...retrieval.profileBlockIds])],
      // D3: the loop's intermediate turns land as trace-channel rows beside this reply (empty for
      // the fixed plan; carried forward when a langchain run fell back to fixed).
      loopMessages: retrieval.loopMessages,
      toolCalls: [
        ...identity.toolCalls,
        ...retrieval.toolCalls,
        {
          toolName: "assess_persona_reply_status",
          toolKind: "reply_status",
          inputSummary: {
            retrievedProfileBlockCount: retrieval.profileBlockIds.length,
            ambiguitySignalCount: retrieval.ambiguitySignals.length,
            missingProfileSignalCount: retrieval.missingProfileSignals.length,
            emptySectionCount: retrieval.emptySections.length
          },
          outputSummary: statusToolCall.decision,
          status: "succeeded"
        },
        {
          toolName: "generate_persona_reply",
          toolKind: "trace",
          inputSummary: {
            lockedReplyStatus: statusToolCall.decision.status,
            profileBlockCount: finalInput.profileBlocks.length,
            historyBlockCount: finalInput.historyBlocks.length,
            userMessageLength: userMessageText.length
          },
          outputSummary: {
            providerResponseId: providerResult.responseId,
            outputTextLength: providerResult.outputTextLength,
            optionalActionHint: finalOutput.optionalActionHint ?? null,
            latencyMs: providerResult.latencyMs
          },
          status: "succeeded"
        }
      ],
      replyStatus: statusToolCall.decision.status,
      strategy: retrieval.run.strategy,
      ...(retrieval.run.fallbackReason === undefined ? {} : { fallbackReason: retrieval.run.fallbackReason }),
      rounds: retrieval.run.rounds,
      stopReason: retrieval.run.stopReason,
      modelRef: providerResult.modelRef,
      promptVersion: replyPrompt.promptVersion,
      policyVersion: replyPrompt.policyVersion
    });

    return {
      status: persistence.status === "already_completed" ? "already_completed" : "completed",
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      personaMessageId: persistence.personaMessage.id,
      traceId: persistence.trace.id,
      replyStatus: persistence.trace.replyStatus
    };
  }

  // E6: deterministic directed relationship supply for roleplay sessions. Empty relationship
  // sections degrade softly (trace row only); read failures never abort the reply.
  private async fetchDirectedRelationshipSupply(input: {
    workspaceId: string;
    targetRoleId: string;
    personaCommitId: string;
    counterpartRoleId: string;
    query: string;
  }): Promise<{ profileBlock?: string; blockIds: string[]; toolCall: PersonaChatReplyPersistenceToolCallInput }> {
    try {
      const output = await this.profileReader.searchRelationshipMemory({
        workspaceId: input.workspaceId,
        roleId: input.targetRoleId,
        personaCommitId: input.personaCommitId,
        counterpartRoleId: input.counterpartRoleId,
        query: input.query
      });
      const blockIds = extractProfileBlockIds(output.profileBlock);
      return {
        profileBlock: output.profileBlock,
        blockIds,
        toolCall: {
          toolName: "directed_relationship_supply",
          toolKind: "profile_read",
          inputSummary: { counterpartRoleId: input.counterpartRoleId, mode: "roleplay" },
          outputSummary: { ...summarizeProfileBlock(output.profileBlock), profileBlockIds: blockIds },
          status: "succeeded"
        }
      };
    } catch (error) {
      return {
        blockIds: [],
        toolCall: {
          toolName: "directed_relationship_supply",
          toolKind: "profile_read",
          inputSummary: { counterpartRoleId: input.counterpartRoleId, mode: "roleplay" },
          outputSummary: isProfileSectionEmptyError(error)
            ? { section: "relationship_memory", emptySection: true, profileBlockIds: [] }
            : { error: summarizeError(error) },
          status: isProfileSectionEmptyError(error) ? "succeeded" : "failed"
        }
      };
    }
  }

  // Selects the configured retrieval strategy and falls back to fixed retrieval on LangChain capability failure.
  private async retrieveForRuntime(input: {
    workspaceId: string;
    sessionId: string;
    userMessageId: string;
    targetRoleId: string;
    personaCommitId?: string;
    userMessageText: string;
    recentMessages: readonly PersonaChatMessage[];
  }): Promise<{
    profileBlocks: string[];
    historyBlocks: string[];
    profileBlockIds: string[];
    ambiguitySignals: string[];
    missingProfileSignals: string[];
    emptySections: ProfileSection[];
    toolCalls: PersonaChatReplyPersistenceToolCallInput[];
    loopMessages: PersonaChatLoopMessageInput[];
    signalSource: "model" | "regex_fallback";
    run: PersonaChatAgentRunSummary;
  }> {
    if (this.runtime === "langchain" && this.langchainModel !== undefined) {
      const config = getDeepAgentConfig("deepagent.persona_chat_orchestrator.v2");
      let langchainRetrieval: Awaited<ReturnType<typeof runLangChainRetrieval>>;
      try {
        langchainRetrieval = await runLangChainRetrieval({
          model: this.langchainModel,
          reader: this.profileReader,
          workspaceId: input.workspaceId,
          sessionId: input.sessionId,
          userMessageId: input.userMessageId,
          targetRoleId: input.targetRoleId,
          ...(input.personaCommitId === undefined ? {} : { personaCommitId: input.personaCommitId }),
          userMessageText: input.userMessageText,
          recentMessages: input.recentMessages,
          maxToolRounds: config?.maxToolRounds ?? 6
        });
      } catch (error) {
        const fixed = await this.retrieveProfileBlocks(input);
        return {
          ...fixed,
          run: {
            strategy: "fixed",
            rounds: 0,
            stopReason: "fallback",
            fallbackReason: summarizeError(error)
          }
        };
      }
      // ADR-017 revision 2 abolished the langchain_zero_blocks fixed fallback: a zero-retrieval
      // run is a legitimate voice-only state (寒暄轮) that status now grades answered, so only a
      // genuine run failure (fallbackReason set) still reroutes to the fixed plan.
      if (langchainRetrieval.run.fallbackReason === undefined) {
        return { ...langchainRetrieval, emptySections: [], signalSource: "model" };
      }

      const fixed = await this.retrieveProfileBlocks(input);
      return {
        ...fixed,
        toolCalls: [...langchainRetrieval.toolCalls, ...fixed.toolCalls],
        // Trace truthfulness (084 §4.3): loop turns already produced before the fallback are still
        // persisted, mirroring the toolCalls merge above.
        loopMessages: langchainRetrieval.loopMessages,
        run: {
          strategy: "fixed",
          rounds: langchainRetrieval.run.rounds,
          stopReason: "fallback",
          fallbackReason: langchainRetrieval.run.fallbackReason
        }
      };
    }

    return this.retrieveProfileBlocks(input);
  }

  // Deterministically fetches the Voice-Core identity supply (P7 L1): the role_profile identity
  // card, the dialogue_style card, the session worldview card (with the optional 当前情绪基调
  // derived from the dialogue block's recent-tone tier), and the memory index card. A role_profile
  // miss marks the core unavailable so the caller locks insufficient_profile before the loop; a
  // dialogue_style or index miss degrades softly (identity without that card).
  private async fetchPersonaIdentity(input: {
    workspaceId: string;
    targetRoleId: string;
    targetRoleDisplayName: string;
    identityComposeVersion: IdentityComposeVersion;
    personaCommitId?: string;
    interlocutorMode?: "self" | "roleplay";
    counterpartDisplayName?: string;
  }): Promise<{
    personaIdentity?: string;
    profileBlockIds: string[];
    toolCalls: PersonaChatReplyPersistenceToolCallInput[];
    coreUnavailable: boolean;
  }> {
    const toolCalls: PersonaChatReplyPersistenceToolCallInput[] = [];
    const profileBlockIds: string[] = [];
    if (input.personaCommitId === undefined) {
      toolCalls.push({
        toolName: "fetch_persona_identity",
        toolKind: "profile_read",
        inputSummary: { roleId: input.targetRoleId, sections: [...identitySections] },
        outputSummary: { error: "no active persona commit for the target role" },
        status: "failed"
      });
      return { profileBlockIds, toolCalls, coreUnavailable: true };
    }

    const sectionBlocks = new Map<string, string>();
    for (const section of identitySections) {
      try {
        const output = await this.profileReader.getRoleProfileBlock({
          workspaceId: input.workspaceId,
          roleId: input.targetRoleId,
          personaCommitId: input.personaCommitId,
          section
        });
        sectionBlocks.set(section, output.profileBlock);
        profileBlockIds.push(...extractProfileBlockIds(output.profileBlock));
      } catch (error) {
        if (section === "role_profile") {
          toolCalls.push({
            toolName: "fetch_persona_identity",
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, sections: [...identitySections] },
            outputSummary: { error: summarizeError(error), failedSection: section },
            status: "failed"
          });
          return { profileBlockIds: [], toolCalls, coreUnavailable: true };
        }
        // dialogue_style may legitimately be empty; identity degrades to the role card alone.
      }
    }

    let memoryIndex: PersonaChatMemoryIndexRead | undefined;
    try {
      memoryIndex = await this.profileReader.readMemoryIndex(input.workspaceId, input.targetRoleId, input.personaCommitId);
    } catch {
      memoryIndex = undefined;
    }

    const dialogueStyleBlock = sectionBlocks.get("dialogue_style");
    const supply = composePersonaSupply({
      composeVersion: input.identityComposeVersion,
      targetRoleDisplayName: input.targetRoleDisplayName,
      roleProfileBlock: sectionBlocks.get("role_profile") ?? "",
      ...(dialogueStyleBlock === undefined ? {} : { dialogueStyleBlock }),
      ...(memoryIndex === undefined ? {} : { memoryIndex }),
      ...(input.interlocutorMode === undefined ? {} : { interlocutorMode: input.interlocutorMode }),
      ...(input.counterpartDisplayName === undefined ? {} : { counterpartDisplayName: input.counterpartDisplayName }),
      sessionTime: this.now()
    });
    const personaIdentity = supply.text;
    toolCalls.push({
      toolName: "fetch_persona_identity",
      toolKind: "profile_read",
      inputSummary: { roleId: input.targetRoleId, sections: [...identitySections] },
      outputSummary: {
        profileBlockIds: [...new Set(profileBlockIds)],
        // identityLength = the ACTUAL delivered supply length: the strip (v4) runs inside
        // composePersonaSupply, so this already reflects the removed sample section (087 §4.4).
        identityLength: personaIdentity.length,
        identityComposeVersion: input.identityComposeVersion,
        sampleSectionStripped: supply.sampleSectionStripped,
        memoryIndexCount:
          memoryIndex === undefined ? 0 : Math.min(MEMORY_INDEX_CAP, memoryIndex.relationships.length + memoryIndex.topics.length + memoryIndex.decisions.length)
      },
      status: "succeeded"
    });

    return { personaIdentity, profileBlockIds: [...new Set(profileBlockIds)], toolCalls, coreUnavailable: false };
  }

  // Runs the deterministic P0 profile retrieval plan and records summaries for persistence.
  private async retrieveProfileBlocks(input: {
    workspaceId: string;
    targetRoleId: string;
    personaCommitId?: string;
    userMessageText: string;
  }): Promise<{
    profileBlocks: string[];
    historyBlocks: string[];
    profileBlockIds: string[];
    ambiguitySignals: string[];
    missingProfileSignals: string[];
    emptySections: ProfileSection[];
    toolCalls: PersonaChatReplyPersistenceToolCallInput[];
    loopMessages: PersonaChatLoopMessageInput[];
    signalSource: "regex_fallback";
    run: PersonaChatAgentRunSummary;
  }> {
    const profileBlocks: string[] = [];
    const profileBlockIds: string[] = [];
    const missingProfileSignals: string[] = [];
    const emptySections: ProfileSection[] = [];
    const toolCalls: PersonaChatReplyPersistenceToolCallInput[] = [];
    const roles = await callPersonaChatProfileReadTool(this.profileReadTools, "list_workspace_roles", { workspaceId: input.workspaceId });
    toolCalls.push({
      toolName: "list_workspace_roles",
      toolKind: "profile_read",
      inputSummary: { workspaceId: input.workspaceId },
      outputSummary: summarizeProfileBlock(roles.profileBlock),
      status: "succeeded"
    });

    // ADR-017 v2 fixed plan: the deterministic sequence is roles -> the three degraded searches
    // (query = the raw user message; empty domains degrade softly). History tools stay optional
    // and are not part of the fixed sequence.
    for (const search of fixedPlanSearchTools) {
      const searchInput = {
        workspaceId: input.workspaceId,
        roleId: input.targetRoleId,
        ...(input.personaCommitId === undefined ? {} : { personaCommitId: input.personaCommitId }),
        query: input.userMessageText
      };
      try {
        const output = await callPersonaChatProfileReadTool(this.profileReadTools, search.toolName, searchInput);
        const blockIds = extractProfileBlockIds(output.profileBlock);
        profileBlocks.push(output.profileBlock);
        profileBlockIds.push(...blockIds);
        toolCalls.push({
          toolName: search.toolName,
          toolKind: "profile_read",
          inputSummary: { roleId: input.targetRoleId, queryLength: input.userMessageText.length },
          outputSummary: {
            ...summarizeProfileBlock(output.profileBlock),
            profileBlockIds: blockIds,
            // ADR-018/E4: backend-owned RAG telemetry (query/hit refIds/scores/endpoint); absent
            // when PERSONA_CHAT_RAG=off so the off-state trace stays byte-identical to E3.
            ...(output.retrievalMeta === undefined ? {} : { retrieval: output.retrievalMeta })
          },
          status: "succeeded"
        });
      } catch (error) {
        if (isProfileSectionEmptyError(error)) {
          emptySections.push(search.section);
          toolCalls.push({
            toolName: search.toolName,
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, queryLength: input.userMessageText.length },
            outputSummary: { section: search.section, emptySection: true, profileBlockIds: [] },
            status: "succeeded"
          });
        } else {
          missingProfileSignals.push(search.missingSignal);
          toolCalls.push({
            toolName: search.toolName,
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, queryLength: input.userMessageText.length },
            outputSummary: { error: summarizeError(error) },
            status: "failed"
          });
        }
      }
    }

    return {
      profileBlocks,
      historyBlocks: [],
      profileBlockIds: [...new Set(profileBlockIds)],
      ambiguitySignals: detectAmbiguitySignals(input.userMessageText),
      missingProfileSignals,
      emptySections,
      toolCalls,
      // The fixed plan has no conversational tool rounds — its reads are deterministic and only
      // recorded in the audit table, never as trace-channel message rows.
      loopMessages: [],
      signalSource: "regex_fallback",
      run: {
        strategy: "fixed",
        rounds: 0,
        stopReason: "completed"
      }
    };
  }
}

// Creates registered Persona Chat profile read tool bindings around a read repository (v2 loop
// tools; the identity direct read is orchestrator-owned and deliberately absent here). The history
// pair receives its runtime scope (current session exclusion, target-role guard) from the caller
// context threaded by the runtimes, not from model input.
export function createPersonaChatProfileReadTools(reader: PersonaChatProfileReadToolReader): readonly PersonaChatProfileReadTool[] {
  return [
    {
      name: "list_workspace_roles",
      surfaceId: profileReadToolSurfaceIds.list_workspace_roles,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.list_workspace_roles),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.listWorkspaceRoles(listWorkspaceRolesToolInputSchema.parse(input)));
      }
    },
    {
      name: "search_relationship_memory",
      surfaceId: profileReadToolSurfaceIds.search_relationship_memory,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.search_relationship_memory),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.searchRelationshipMemory(searchRelationshipMemoryInputSchema.parse(input)));
      }
    },
    {
      name: "search_topic_memory",
      surfaceId: profileReadToolSurfaceIds.search_topic_memory,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.search_topic_memory),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.searchTopicMemory(searchTopicMemoryInputSchema.parse(input)));
      }
    },
    {
      name: "search_decision_memory",
      surfaceId: profileReadToolSurfaceIds.search_decision_memory,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.search_decision_memory),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.searchDecisionMemory(searchDecisionMemoryInputSchema.parse(input)));
      }
    },
    {
      name: "list_history_sessions",
      surfaceId: profileReadToolSurfaceIds.list_history_sessions,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.list_history_sessions),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.listHistorySessions(listHistorySessionsInputSchema.parse(input)));
      }
    },
    {
      name: "get_history_messages",
      surfaceId: profileReadToolSurfaceIds.get_history_messages,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.get_history_messages),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        const parsed = getHistoryMessagesInputSchema.parse(input) as GetHistoryMessagesInput & { targetRoleId?: string };
        return profileReadToolOutputSchema.parse(await reader.getHistoryMessages({ ...parsed, targetRoleId: parsed.targetRoleId ?? "" }));
      }
    }
  ];
}

// Invokes one registered profile read tool by stable tool name.
export async function callPersonaChatProfileReadTool(
  tools: readonly PersonaChatProfileReadTool[],
  name: PersonaChatProfileReadToolName,
  input: unknown
): Promise<ProfileReadToolOutput> {
  const tool = tools.find((entry) => entry.name === name);
  if (tool === undefined) {
    throw new Error(`Persona Chat profile read tool '${name}' is not registered.`);
  }

  return tool.call(input);
}

// Assesses and locks Persona Chat reply status before final response generation.
export function assessPersonaReplyStatus(
  input: AssessPersonaReplyStatusInput,
  signalSource: ReplyStatusDecision["signalSource"] = "regex_fallback"
): PersonaReplyStatusToolCall {
  const parsed = assessPersonaReplyStatusInputSchema.parse(input);
  const decision = assessReplyStatusDecision(parsed, signalSource);

  return {
    toolName: "assess_persona_reply_status",
    surfaceId: "persona.reply_status.assess.v1",
    surface: requirePersonaChatSurface("persona.reply_status.assess.v1", "policy_tool", "trace_only"),
    decision
  };
}

// Builds final reply provider input only after a status tool result exists.
export function buildPersonaReplyGenerateInput(input: BuildPersonaReplyGenerateInput): PersonaReplyGenerateInput {
  if (input.statusToolCall === undefined) {
    throw new Error("Final Persona Chat reply input requires assess_persona_reply_status tool output.");
  }
  assertReplyStatusToolCall(input.statusToolCall);
  requirePersonaChatSurface("persona.reply.generate.v1", "provider", "trace_only");

  return personaReplyGenerateInputSchema.parse({
    lockedReplyStatus: input.statusToolCall.decision.status,
    profileBlocks: input.profileBlocks,
    historyBlocks: input.historyBlocks ?? [],
    userMessage: input.userMessage,
    ...(input.personaIdentity === undefined ? {} : { personaIdentity: input.personaIdentity })
  });
}

// Parses final provider output through the status-free Persona Chat schema.
export function parsePersonaChatFinalOutput(output: unknown): PersonaChatFinalOutput {
  return personaChatFinalOutputSchema.parse(output);
}

// Loads and verifies an AI-registry read tool entry for Persona Chat.
function requireReadToolSurface(surfaceId: SurfaceId): ToolSurfaceEntry {
  const surface = getToolSurface(surfaceId);
  if (surface === undefined) {
    throw new Error(`Profile read surface '${surfaceId}' is not registered.`);
  }
  if (surface.runtime !== "read_tool" || surface.dbWritePermission !== "none" || !surface.allowedCallers.includes("persona_chat")) {
    throw new Error(`Profile read surface '${surfaceId}' is not allowed for Persona Chat read execution.`);
  }

  return surface;
}

// Loads and verifies a Persona Chat surface by runtime and write permission.
function requirePersonaChatSurface(surfaceId: SurfaceId, runtime: ToolSurfaceEntry["runtime"], dbWritePermission: ToolSurfaceEntry["dbWritePermission"]): ToolSurfaceEntry {
  const surface = getToolSurface(surfaceId);
  if (surface === undefined) {
    throw new Error(`Persona Chat surface '${surfaceId}' is not registered.`);
  }
  if (surface.runtime !== runtime || surface.dbWritePermission !== dbWritePermission || !surface.allowedCallers.includes("persona_chat")) {
    throw new Error(`Persona Chat surface '${surfaceId}' does not match the required execution boundary.`);
  }

  return surface;
}

// Computes the policy-owned status decision from retrieval, ambiguity, missing, and empty signals.
// B2 narrowing: insufficient_profile is reserved for a missing/empty role_profile core section (or a
// policy block), or an entirely empty retrieval. Any other empty or missing domain degrades to
// `answered` with a boundary note so partial persona versions stay conversational.
function assessReplyStatusDecision(input: AssessPersonaReplyStatusInput, signalSource: ReplyStatusDecision["signalSource"]): ReplyStatusDecision {
  if (input.ambiguitySignals.length > 0) {
    const reasonCode = ambiguityReasonCode(input.ambiguitySignals);
    return replyStatusDecisionSchema.parse({
      status: "needs_clarification",
      reasonCode,
      signalSource,
      profileBlockIds: input.retrievedProfileBlockIds,
      clarificationSlot: clarificationSlotForReason(reasonCode),
      shortBoundaryNote: input.ambiguitySignals[0]
    });
  }

  const emptySections = input.emptySections ?? [];
  // ADR-017 revision 1: the role_profile core miss is normally decided BEFORE the loop (identity
  // direct-fetch failure feeds a core missing signal here); revision 2: zero retrieved blocks no
  // longer force insufficient_profile — a greeting turn with no memory hits is a legitimate
  // voice-only answered state.
  const roleProfileUnavailable = includesCoreProfileMiss(input.missingProfileSignals) || emptySections.includes("role_profile");

  if (roleProfileUnavailable) {
    const reasonCode = missingProfileReasonCode(input.missingProfileSignals);
    return replyStatusDecisionSchema.parse({
      status: "insufficient_profile",
      reasonCode,
      signalSource,
      profileBlockIds: input.retrievedProfileBlockIds,
      shortBoundaryNote: input.missingProfileSignals[0] ?? describeEmptySections(emptySections) ?? "No profile blocks were retrieved.",
      ...(emptySections.length === 0 ? {} : { emptySections })
    });
  }

  if (input.missingProfileSignals.length > 0 || emptySections.length > 0) {
    const reasonCode = input.missingProfileSignals.length > 0 ? missingProfileReasonCode(input.missingProfileSignals) : "ok_profile_context";
    return replyStatusDecisionSchema.parse({
      status: "answered",
      reasonCode,
      signalSource,
      profileBlockIds: input.retrievedProfileBlockIds,
      shortBoundaryNote: describeDegradedDimensions(input.missingProfileSignals, emptySections),
      ...(emptySections.length === 0 ? {} : { emptySections })
    });
  }

  return replyStatusDecisionSchema.parse({
    status: "answered",
    reasonCode: "ok_profile_context",
    signalSource,
    profileBlockIds: input.retrievedProfileBlockIds
  });
}

// Determines whether any missing-profile signal names the role_profile core section or a policy
// block, the only missing-signal classes that still force insufficient_profile after B2 narrowing.
function includesCoreProfileMiss(missingProfileSignals: readonly string[]): boolean {
  return missingProfileSignals.some((signal) => {
    const lower = signal.toLowerCase();
    if (lower.includes("policy") || lower.includes("blocked")) {
      return true;
    }
    if (lower.includes("dialogue") || lower.includes("decision") || lower.includes("relationship") || lower.includes("topic")) {
      return false;
    }

    return lower.includes("role");
  });
}

// Builds a short human note naming empty (no-content) persona domains, or undefined when none.
function describeEmptySections(emptySections: readonly string[]): string | undefined {
  if (emptySections.length === 0) {
    return undefined;
  }

  return `No stored content for: ${emptySections.join(", ")}.`;
}

// Builds the degraded-answer boundary note from non-core missing signals and empty domains.
function describeDegradedDimensions(missingProfileSignals: readonly string[], emptySections: readonly string[]): string {
  const parts: string[] = [...missingProfileSignals];
  const emptyNote = describeEmptySections(emptySections);
  if (emptyNote !== undefined) {
    parts.push(emptyNote);
  }

  return parts.length > 0 ? parts.join(" ") : "Some persona dimensions have limited information.";
}

// Maps ambiguity signals to the required reply-status reason code.
function ambiguityReasonCode(signals: readonly string[]): ReplyStatusReasonCode {
  const joined = signals.join(" ").toLowerCase();
  if (joined.includes("target")) {
    return "ambiguous_target_role";
  }
  if (joined.includes("counterpart")) {
    return "ambiguous_counterpart";
  }

  return "ambiguous_topic";
}

// Maps missing-profile signals to the required reply-status reason code.
function missingProfileReasonCode(signals: readonly string[]): ReplyStatusReasonCode {
  const joined = signals.join(" ").toLowerCase();
  if (joined.includes("policy") || joined.includes("blocked")) {
    return "policy_blocked_from_profile_use";
  }
  if (joined.includes("relationship")) {
    return "missing_relationship_memory";
  }
  if (joined.includes("topic")) {
    return "missing_topic_memory";
  }

  return "missing_role_profile";
}

// Maps ambiguity reason codes to a clarification slot for the final reply branch.
function clarificationSlotForReason(reasonCode: ReplyStatusReasonCode): "target_role" | "counterpart_role" | "topic" {
  if (reasonCode === "ambiguous_target_role") {
    return "target_role";
  }
  if (reasonCode === "ambiguous_counterpart") {
    return "counterpart_role";
  }

  return "topic";
}

// Verifies final generation uses the actual reply-status policy tool result.
function assertReplyStatusToolCall(statusToolCall: PersonaReplyStatusToolCall): void {
  if (
    statusToolCall.toolName !== "assess_persona_reply_status" ||
    statusToolCall.surfaceId !== "persona.reply_status.assess.v1" ||
    !isPersonaReplyStatus(statusToolCall.decision.status)
  ) {
    throw new Error("Final Persona Chat reply input requires a valid assess_persona_reply_status tool result.");
  }
}

// Narrows unknown status values to the contract-owned PersonaReplyStatus enum.
function isPersonaReplyStatus(value: unknown): value is PersonaReplyStatus {
  return value === "answered" || value === "needs_clarification" || value === "insufficient_profile";
}

// Finds the existing persisted user message that triggered reply generation. User rows are always
// chat-channel text content (084); the channel predicate keeps trace rows out of the lookup.
function requireUserMessage(messages: readonly PersonaChatMessage[], userMessageId: string): PersonaChatMessage {
  const message = messages.find((item) => item.id === userMessageId && item.sender === "user" && item.channel === "chat");
  if (message === undefined) {
    throw new Error(`Persona Chat user message '${userMessageId}' was not found.`);
  }

  return message;
}

// Narrows a user message to its text body (user rows are always kind=text content).
function requireUserMessageText(message: PersonaChatMessage): string {
  const text = personaChatMessageText(message);
  if (text === undefined) {
    throw new Error(`Persona Chat user message '${message.id}' has no text content.`);
  }

  return text;
}

// Resolves the commit selected by a session or active target head.
function resolveChatCommitId(detail: PersonaChatSessionDetailResponse): string | undefined {
  return detail.session.defaultCommitId ?? detail.targetRole.activeCommitId ?? detail.defaultCommitId;
}

// Resolves the active final reply prompt metadata for persistence, honoring AI_PROMPT_OVERRIDES.
function requirePersonaReplyPrompt(): ProviderPromptTemplateEntry {
  return resolveActivePrompt("persona.reply.generate.v1");
}

// Builds the empty retrieval result used when the Voice-Core direct fetch fails before the loop:
// the core missing signal routes assessReplyStatusDecision to insufficient_profile without any
// loop tool calls (ADR-017 revision 1).
function emptyRetrievalForCoreMiss(): {
  profileBlocks: string[];
  historyBlocks: string[];
  profileBlockIds: string[];
  ambiguitySignals: string[];
  missingProfileSignals: string[];
  emptySections: ProfileSection[];
  toolCalls: PersonaChatReplyPersistenceToolCallInput[];
  loopMessages: PersonaChatLoopMessageInput[];
  signalSource: "regex_fallback";
  run: PersonaChatAgentRunSummary;
} {
  return {
    profileBlocks: [],
    historyBlocks: [],
    profileBlockIds: [],
    ambiguitySignals: [],
    missingProfileSignals: ["role_profile core section is unavailable"],
    emptySections: ["role_profile"],
    toolCalls: [],
    loopMessages: [],
    signalSource: "regex_fallback",
    run: { strategy: "fixed", rounds: 0, stopReason: "completed" }
  };
}

// Renders the current session's recent turns (newest last, current user message excluded, capped at
// 20) as one deterministic [HistoryBlock] for the generation input — PRD §4 C4 always-on injection.
// Returns undefined for a first turn with no prior messages.
const RECENT_HISTORY_LIMIT = 20;
function composeRecentHistoryBlock(
  sessionId: string,
  messages: readonly PersonaChatMessage[],
  currentUserMessageId: string
): string | undefined {
  // Only chat-channel turns feed the final-generate history block; trace-channel loop turns never
  // pollute the prompt history (084 §4.2).
  const prior = messages.filter((message) => message.id !== currentUserMessageId && message.channel === "chat");
  if (prior.length === 0) {
    return undefined;
  }
  const recent = prior.slice(-RECENT_HISTORY_LIMIT);

  return [
    "[HistoryBlock]",
    `blockId: history:${sessionId}:recent:limit:${RECENT_HISTORY_LIMIT}`,
    `session: ${sessionId}`,
    "order: oldest_first",
    "messages:",
    ...recent.map((message) => `- sender: ${message.sender}; text: ${(personaChatMessageText(message) ?? "").replace(/\s+/gu, " ").trim()}`),
    "[/HistoryBlock]"
  ].join("\n");
}

// 087 §3 P3: the identity-supply layout is a pure function of the bound reply template version.
// "compose-persona-identity.v1" is the byte-identical legacy (pre-v4) layout — the sole rollback
// arm's contract; "compose-persona-supply.v6" is the gist-only new layout (§3 L2, sample section
// stripped). 095: v5 dropped the L1「近期表达倾向」line that v4 carried — L2 对话风格 already holds the
// full tone signal, and取证 confirmed the duplicated L1 injection amplified scene re-enactment. v6
// (095 冷启动场景框架收敛) additionally (b) renders the 记忆索引 name-only (type + name, gist bodies
// dropped so decision/topic scene gists no longer frame the opening) and (c) adds an L1「当前情境」
// anchor line pinning a no-agenda casual chat. The promptVersion→layout branch is unchanged (the v4
// reply template still selects the new layout). The legacy memory-index body (with gist) stays for
// the rollback arm; only the new layout renders the name-only index.
export type IdentityComposeVersion = "compose-persona-identity.v1" | "compose-persona-supply.v6";

type PersonaSupplyComposeInput = {
  targetRoleDisplayName: string;
  roleProfileBlock: string;
  dialogueStyleBlock?: string;
  memoryIndex?: PersonaChatMemoryIndexRead;
  interlocutorMode?: "self" | "roleplay";
  counterpartDisplayName?: string;
  sessionTime: Date;
};

export type PersonaSupplyResult = { text: string; sampleSectionStripped: boolean | "fail_closed" };

// Dispatches to the layout selected by the resolved reply template version. Pure function of its
// inputs (injected clock) so tests can freeze both arms.
function composePersonaSupply(input: PersonaSupplyComposeInput & { composeVersion: IdentityComposeVersion }): PersonaSupplyResult {
  if (input.composeVersion === "compose-persona-supply.v6") {
    return composePersonaSupplyV6(input);
  }
  return { text: composePersonaIdentityLegacy(input), sampleSectionStripped: false };
}

// Legacy (pre-v4) supply layout: identity card first, then the worldview card (with the original
// 当前情绪基调 label), the dialogue-style card rendered verbatim (samples NOT stripped), and the
// memory index card. Byte-identical to the pre-087 composePersonaIdentity output — pinned by the v3
// rollback-arm test. Do not restructure without updating that snapshot.
function composePersonaIdentityLegacy(input: PersonaSupplyComposeInput): string {
  const lines: string[] = ["【身份卡片】", input.roleProfileBlock, "", "【会话世界观】"];
  lines.push(`你正以「${input.targetRoleDisplayName}」本人的身份，通过文字与人聊天。`);
  // E6 (PRD §4 C2): the interlocutor line carries the session's true identity binding.
  if (input.counterpartDisplayName !== undefined) {
    lines.push(
      input.interlocutorMode === "roleplay"
        ? `对话者：对方正在扮演「${input.counterpartDisplayName}」与你交谈（角色扮演场景，对方并非本人）。`
        : `对话者：你正在与「${input.counterpartDisplayName}」文字交谈。`
    );
  } else {
    lines.push("对话者：你正在与一位用户文字交谈。");
  }
  lines.push(`当前时间：${input.sessionTime.toISOString()}`);
  const recentMood = deriveRecentToneMood(input.dialogueStyleBlock);
  if (recentMood !== undefined) {
    lines.push(`当前情绪基调：${recentMood}`);
  }
  if (input.dialogueStyleBlock !== undefined) {
    lines.push("", "【对话风格】", input.dialogueStyleBlock);
  }
  const indexLines = buildMemoryIndexLines(input.memoryIndex);
  if (indexLines.length > 0) {
    lines.push("", "【记忆索引】（你知道自己记得这些；细节用检索工具按需取用，不要主动铺陈）");
    lines.push(...indexLines);
  }

  return lines.join("\n");
}

// v6 (095 冷启动场景框架收敛) gist-only supply layout. L1 会话世界观 stays at the top (identity
// declaration, interlocutor, time), now anchored by an explicit 当前情境 line pinning a no-agenda
// casual chat so residual decision/topic scene framing cannot steer the cold open (c). L2 人格材料区
// leads with a delimiter that frames every card as material, then 身份卡片 → 对话风格(sample-stripped)
// → 记忆索引 in their unchanged relative order. Changes from v5: (b) the 记忆索引 renders name-only
// (type + name via buildMemoryIndexNameLines) — gist bodies (decision/topic scene gists) are no longer
// rendered into the identity supply; (c) the 当前情境 anchor line above. v5's change from v4 stands:
// no L1 近期表达倾向 recent-tone line — L2 对话风格 already carries the full tone signal, and the
// duplicated L1 injection was取证-confirmed as a scene-re-enactment amplifier (095 evidence-note).
function composePersonaSupplyV6(input: PersonaSupplyComposeInput): PersonaSupplyResult {
  const lines: string[] = ["【会话世界观】"];
  lines.push(`你正以「${input.targetRoleDisplayName}」本人的身份，通过文字与人聊天。`);
  // E6 (PRD §4 C2): the interlocutor line carries the session's true identity binding.
  if (input.counterpartDisplayName !== undefined) {
    lines.push(
      input.interlocutorMode === "roleplay"
        ? `对话者：对方正在扮演「${input.counterpartDisplayName}」与你交谈（角色扮演场景，对方并非本人）。`
        : `对话者：你正在与「${input.counterpartDisplayName}」文字交谈。`
    );
  } else {
    lines.push("对话者：你正在与一位用户文字交谈。");
  }
  lines.push(`当前时间：${input.sessionTime.toISOString()}`);
  // 095 (c) L1 当前情境 anchor: pins the cold open as an agenda-free casual chat so residual scene
  // gists (decision/topic 情境) cannot frame the opening into a work/meeting/interview flow.
  lines.push(
    "当前情境：一次刚刚开始的日常文字闲聊，没有预设议程；除非对方在本次对话中明确提出，不要进入任何工作、会议或面试等场景流程。"
  );

  // §3 L2 前置定界行: everything below is material, not lines to perform.
  lines.push("", "以下是你的记忆资料——你是谁、如何说话、记得什么。资料是素材，不是台词。");
  lines.push("", "【身份卡片】", input.roleProfileBlock);

  let sampleSectionStripped: boolean | "fail_closed" = false;
  if (input.dialogueStyleBlock !== undefined) {
    // D1 gist-only: unconditionally strip the verbatim 语感样本 section from existing v1 blocks.
    const stripped = stripDialogueSampleSection(input.dialogueStyleBlock);
    sampleSectionStripped = stripped.stripped;
    lines.push("", "【对话风格】", stripped.block);
  }

  const indexLines = buildMemoryIndexNameLines(input.memoryIndex);
  if (indexLines.length > 0) {
    // 095 (b): the index renders type + name only (name-only), the gist body is NOT rendered — the
    // scene gists it used to carry (决策情境/话题 gists) were取证-confirmed as a cold-open scene
    // framer. Parenthetical rewritten to a pure metamemory boundary (细节按需回忆, no tools).
    lines.push("", "【记忆索引】（你记得这些主题与情境；对方问及时再回忆细节）");
    lines.push(...indexLines);
  }

  return { text: lines.join("\n"), sampleSectionStripped };
}

// Builds the memory-index bullet lines WITH gist bodies (relationship one-liners + topic/decision key
// summaries), capped at MEMORY_INDEX_CAP. Legacy (rollback) layout only — the gist-carrying index is
// pinned byte-identical by the v3 rollback-arm test.
function buildMemoryIndexLines(memoryIndex: PersonaChatMemoryIndexRead | undefined): string[] {
  if (memoryIndex === undefined) {
    return [];
  }
  const indexLines: string[] = [];
  for (const relationship of memoryIndex.relationships) {
    indexLines.push(`- 人物「${relationship.counterpartDisplayName}」：${relationship.currentSummary}`);
  }
  for (const topic of memoryIndex.topics) {
    indexLines.push(`- 话题「${topic.topicKey}」：${firstIndexSentence(topic.currentSummary)}`);
  }
  for (const decision of [...memoryIndex.decisions].sort((left, right) => right.importOrdinal - left.importOrdinal)) {
    indexLines.push(`- 决策情境「${decision.subject}」：${firstIndexSentence(decision.summary)}`);
  }

  return indexLines.slice(0, MEMORY_INDEX_CAP);
}

// 095 (b): builds the memory-index bullet lines NAME-ONLY (type + name, no gist body), capped at
// MEMORY_INDEX_CAP. The v6 layout uses this so the decision/topic scene gists never render into the
// identity supply (取证-confirmed cold-open scene framer). Same source data, same order/cap as the
// legacy builder — only the gist tail is dropped; the full gist stays in the DB, unread here.
function buildMemoryIndexNameLines(memoryIndex: PersonaChatMemoryIndexRead | undefined): string[] {
  if (memoryIndex === undefined) {
    return [];
  }
  const indexLines: string[] = [];
  for (const relationship of memoryIndex.relationships) {
    indexLines.push(`- 人物「${relationship.counterpartDisplayName}」`);
  }
  for (const topic of memoryIndex.topics) {
    indexLines.push(`- 话题「${topic.topicKey}」`);
  }
  for (const decision of [...memoryIndex.decisions].sort((left, right) => right.importOrdinal - left.importOrdinal)) {
    indexLines.push(`- 决策情境「${decision.subject}」`);
  }

  return indexLines.slice(0, MEMORY_INDEX_CAP);
}

// Strips the verbatim 语感样本 (voice-sample) section from a nl-memory-note.v1 dialogue_style block
// (087 §4/W2.3, D1 unconditional). Removes lines from the frozen label line (inclusive) up to — but
// not including — the closing [/ProfileBlock] line. Absent label (v2 blocks never render it) → no-op
// { stripped:false }. Fail-closed: a present label with no closing marker after it discards
// everything from the label onward (strip more rather than leak samples) and reports "fail_closed".
export function stripDialogueSampleSection(block: string): { block: string; stripped: boolean | "fail_closed" } {
  const lines = block.split("\n");
  const labelIndex = lines.findIndex((line) => line.startsWith(DIALOGUE_SAMPLE_LABEL));
  if (labelIndex === -1) {
    return { block, stripped: false };
  }
  const closeIndex = lines.findIndex((line, index) => index > labelIndex && line.trim() === "[/ProfileBlock]");
  if (closeIndex === -1) {
    return { block: lines.slice(0, labelIndex).join("\n"), stripped: "fail_closed" };
  }

  return { block: [...lines.slice(0, labelIndex), ...lines.slice(closeIndex)].join("\n"), stripped: true };
}

// Extracts the recent-tone tier bullets from the dialogue_style NL block (ADR-019 B2): the lines
// after the 近期语气基调 header until the next non-bullet line, joined as one mood phrase.
function deriveRecentToneMood(dialogueStyleBlock: string | undefined): string | undefined {
  if (dialogueStyleBlock === undefined) {
    return undefined;
  }
  const blockLines = dialogueStyleBlock.split("\n");
  const headerIndex = blockLines.findIndex((line) => line.startsWith("近期语气基调"));
  if (headerIndex === -1) {
    return undefined;
  }
  const moods: string[] = [];
  for (let index = headerIndex + 1; index < blockLines.length; index += 1) {
    const line = blockLines[index] ?? "";
    if (!line.startsWith("- ")) {
      break;
    }
    moods.push(line.slice(2));
  }

  return moods.length === 0 ? undefined : moods.join("；");
}

// Returns the first sentence of a memory-index summary line (deterministic truncation).
function firstIndexSentence(text: string): string {
  const match = /^[^。！？!?]*[。！？!?]?/u.exec(text.trim());
  const sentence = (match?.[0] ?? text).trim();
  return sentence.length === 0 ? text.trim() : sentence;
}

// Detects ambiguity signals without using free-form model output. Only the regex_fallback path
// uses this helper (the LangChain path takes model-authored signals); it emits canonical English
// signal strings so downstream reason-code classification stays contract-stable. Chinese
// demonstrative-reference patterns are covered here because product data is Chinese and the
// prior English-only fallback produced zero ambiguity signals for it.
function detectAmbiguitySignals(userMessageText: string): string[] {
  const lower = userMessageText.toLowerCase();
  const signals: string[] = [];
  if (
    lower.includes("which target") ||
    lower.includes("which person") ||
    lower.includes("who should") ||
    /哪个角色|哪一个角色|哪位|哪个人|谁来(回答|说|回)|该谁|应该谁/u.test(userMessageText)
  ) {
    signals.push("target role is ambiguous");
  }
  if (
    lower.includes("which counterpart") ||
    lower.includes("which relationship") ||
    /哪个关系|哪一段关系|哪段关系|对方是谁|跟谁|和谁|与谁/u.test(userMessageText)
  ) {
    signals.push("counterpart role is ambiguous");
  }
  if (
    lower.includes("what topic") ||
    lower.includes("which topic") ||
    /那件事|这件事|那个事|那事儿|那件|哪件事|哪一件事|你说的是哪|你指的是哪|指的是哪个|指的是哪件|哪个话题|之前那件/u.test(userMessageText)
  ) {
    signals.push("topic is ambiguous");
  }

  return signals;
}

// Summarizes a ProfileBlock string without storing full raw block text in tool-call summaries.
function summarizeProfileBlock(profileBlock: string): Record<string, unknown> {
  return {
    outputLength: profileBlock.length,
    section: firstRegexCapture(profileBlock, /^section:\s*(.+)$/imu),
    roleId: firstRegexCapture(profileBlock, /^role:\s*(.+)$/imu),
    commitId: firstRegexCapture(profileBlock, /^commit:\s*(.+)$/imu)
  };
}

// Extracts profile block ids from the string wrapper when the repository includes them.
function extractProfileBlockIds(profileBlock: string): string[] {
  const ids = [...profileBlock.matchAll(/^blockId:\s*(\S+)$/gimu)].map((match) => match[1]).filter((value): value is string => value !== undefined);
  if (ids.length > 0) {
    return ids;
  }

  const digest = simpleDeterministicDigest(profileBlock);
  return [`profile_block_${digest}`];
}

// Returns the first regex capture or undefined.
function firstRegexCapture(value: string, pattern: RegExp): string | undefined {
  const capture = pattern.exec(value)?.[1]?.trim();
  return capture === undefined || capture.length === 0 ? undefined : capture;
}

// Produces a short deterministic non-cryptographic digest for fallback block references.
function simpleDeterministicDigest(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16);
}

// Summarizes errors for trace output without leaking raw stack traces.
function summarizeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
}

// Detects the repository's typed empty-section result by its stable error code, without importing
// the @persona-memory/db error class (keeps deepagent-runtime free of a db dependency). An empty
// section (no persona_profile_blocks rows) is a degradable domain, not a read failure.
function isProfileSectionEmptyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "PROFILE_SECTION_EMPTY"
  );
}

// Enforces final reply text boundaries that do not require another model call.
function validateFinalReplyOutput(finalOutput: PersonaChatFinalOutput): void {
  if (/\b(i am|i'm)\s+the\s+real\b/iu.test(finalOutput.messageText)) {
    throw new Error("Persona Chat final reply must not claim to be the real person.");
  }
}
