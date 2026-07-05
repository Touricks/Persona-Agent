// DeepAgent runtime bindings for Persona Chat profile read tool surfaces.
import {
  assessPersonaReplyStatusInputSchema,
  getChatHistoryBlockInputSchema,
  getRelationshipProfileBlockInputSchema,
  getRoleProfileBlockInputSchema,
  listWorkspaceRolesToolInputSchema,
  personaChatFinalOutputSchema,
  personaChatMessageListResponseSchema,
  personaChatResponseStatusSchema,
  personaChatSessionDetailResponseSchema,
  personaReplyGenerateInputSchema,
  profileReadToolOutputSchema,
  replyStatusDecisionSchema,
  type AssessPersonaReplyStatusInput,
  searchTopicProfileBlockInputSchema,
  type GetChatHistoryBlockInput,
  type GetRelationshipProfileBlockInput,
  type GetRoleProfileBlockInput,
  type ListWorkspaceRolesToolInput,
  type PersonaChatFinalOutput,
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
  type SearchTopicProfileBlockInput
} from "@persona-memory/contracts";
import { getDeepAgentConfig, resolveActivePrompt, getToolSurface, type ProviderPromptTemplateEntry, type SurfaceId, type ToolSurfaceEntry } from "@persona-memory/ai";
import { runLangChainRetrieval, type PersonaChatLangChainModel } from "./langchain/agent";
import type { PersonaChatAgentRunSummary } from "./langchain/trace-bridge";

export const personaChatProfileReadToolNames = [
  "list_workspace_roles",
  "get_role_profile_block",
  "get_relationship_profile_block",
  "search_topic_profile_block",
  "get_chat_history_block"
] as const;

export type PersonaChatProfileReadToolName = (typeof personaChatProfileReadToolNames)[number];

export type PersonaChatProfileReadToolReader = Readonly<{
  listWorkspaceRoles(input: ListWorkspaceRolesToolInput): Promise<ProfileReadToolOutput>;
  getRoleProfileBlock(input: GetRoleProfileBlockInput): Promise<ProfileReadToolOutput>;
  getRelationshipProfileBlock(input: GetRelationshipProfileBlockInput): Promise<ProfileReadToolOutput>;
  searchTopicProfileBlock(input: SearchTopicProfileBlockInput): Promise<ProfileReadToolOutput>;
  getChatHistoryBlock(input: GetChatHistoryBlockInput): Promise<ProfileReadToolOutput>;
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
  get_role_profile_block: "profile.read.role_block.v1",
  get_relationship_profile_block: "profile.read.relationship_block.v1",
  search_topic_profile_block: "profile.read.topic_block.v1",
  get_chat_history_block: "persona.chat_history.read.v1"
} as const satisfies Record<PersonaChatProfileReadToolName, SurfaceId>;

const roleProfileSections = ["role_profile", "dialogue_style", "decision_action"] as const;

export class PersonaChatOrchestrator {
  private readonly profileReadTools: readonly PersonaChatProfileReadTool[];
  private readonly profileReader: PersonaChatProfileReadToolReader;
  private readonly provider: PersonaChatFinalReplyProvider;
  private readonly repository: PersonaChatOrchestratorRepository;
  private readonly runtime: PersonaChatRuntime;
  private readonly langchainModel: PersonaChatLangChainModel | undefined;

  // Creates a Persona Chat orchestrator from durable repositories and provider boundaries.
  constructor(input: {
    profileReader: PersonaChatProfileReadToolReader;
    provider: PersonaChatFinalReplyProvider;
    repository: PersonaChatOrchestratorRepository;
    runtime?: PersonaChatRuntime;
    langchainModel?: PersonaChatLangChainModel;
  }) {
    this.profileReadTools = createPersonaChatProfileReadTools(input.profileReader);
    this.profileReader = input.profileReader;
    this.provider = input.provider;
    this.repository = input.repository;
    this.runtime = input.runtime ?? "fixed";
    this.langchainModel = input.langchainModel;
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
    const resolvedCommitId = resolveChatCommitId(detail);
    const retrieval = await this.retrieveForRuntime({
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      targetRoleId: detail.session.targetRoleId,
      ...(resolvedCommitId === undefined ? {} : { personaCommitId: resolvedCommitId }),
      userMessageText: userMessage.text,
      recentMessages: messages.messages
    });
    const statusToolCall = assessPersonaReplyStatus({
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      resolvedRoleIds: [detail.session.targetRoleId],
      retrievedProfileBlockIds: retrieval.profileBlockIds,
      questionOrMessage: userMessage.text,
      ambiguitySignals: retrieval.ambiguitySignals,
      missingProfileSignals: retrieval.missingProfileSignals,
      emptySections: retrieval.emptySections
    }, retrieval.signalSource);
    const finalInput = buildPersonaReplyGenerateInput({
      statusToolCall,
      profileBlocks: retrieval.profileBlocks,
      historyBlocks: retrieval.historyBlocks,
      userMessage: userMessage.text
    });
    const providerResult = await this.provider.generatePersonaReply(finalInput);
    const finalOutput = parsePersonaChatFinalOutput(providerResult.finalOutput);
    validateFinalReplyOutput(finalOutput);
    const prompt = requirePersonaReplyPrompt();
    const persistence = await this.repository.recordPersonaChatReplyForUserMessage({
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      userMessageId: input.userMessageId,
      personaMessageText: finalOutput.messageText,
      targetRoleIds: [detail.session.targetRoleId],
      usedPersonaCommitIds: resolvedCommitId === undefined ? [] : [resolvedCommitId],
      usedProfileBlockIds: retrieval.profileBlockIds,
      toolCalls: [
        ...retrieval.toolCalls,
        {
          toolName: "assess_persona_reply_status",
          toolKind: "reply_status",
          inputSummary: {
            retrievedProfileBlockCount: retrieval.profileBlockIds.length,
            ambiguitySignalCount: detectAmbiguitySignals(userMessage.text).length,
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
            profileBlockCount: retrieval.profileBlocks.length,
            historyBlockCount: retrieval.historyBlocks.length,
            userMessageLength: userMessage.text.length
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
      promptVersion: prompt.promptVersion,
      policyVersion: prompt.policyVersion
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
    signalSource: "model" | "regex_fallback";
    run: PersonaChatAgentRunSummary;
  }> {
    if (this.runtime === "langchain" && this.langchainModel !== undefined) {
      const config = getDeepAgentConfig("deepagent.persona_chat_orchestrator.v1");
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
      // A LangChain run that emitted signals but retrieved zero profile blocks is a
      // retrieval-strategy fluctuation, not a genuinely empty persona: fall back to the
      // deterministic fixed plan before status assessment so search variance never
      // amplifies into a refusal. Ambiguity clarifications are exempt — they need no profile
      // blocks, so a zero-block ambiguous run stays on the model path.
      const langchainAmbiguous = langchainRetrieval.ambiguitySignals.length > 0;
      if (langchainRetrieval.run.fallbackReason === undefined && (langchainRetrieval.profileBlockIds.length > 0 || langchainAmbiguous)) {
        return { ...langchainRetrieval, emptySections: [], signalSource: "model" };
      }

      const fixed = await this.retrieveProfileBlocks(input);
      const fallbackReason = langchainRetrieval.run.fallbackReason ?? "langchain_zero_blocks";
      return {
        ...fixed,
        toolCalls: [...langchainRetrieval.toolCalls, ...fixed.toolCalls],
        run: {
          strategy: "fixed",
          rounds: langchainRetrieval.run.rounds,
          stopReason: "fallback",
          fallbackReason
        }
      };
    }

    return this.retrieveProfileBlocks(input);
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

    for (const section of roleProfileSections) {
      try {
        const output = await callPersonaChatProfileReadTool(this.profileReadTools, "get_role_profile_block", {
          workspaceId: input.workspaceId,
          roleId: input.targetRoleId,
          ...(input.personaCommitId === undefined ? {} : { personaCommitId: input.personaCommitId }),
          section
        });
        const blockIds = extractProfileBlockIds(output.profileBlock);
        profileBlocks.push(output.profileBlock);
        profileBlockIds.push(...blockIds);
        toolCalls.push({
          toolName: "get_role_profile_block",
          toolKind: "profile_read",
          inputSummary: { roleId: input.targetRoleId, section },
          outputSummary: { ...summarizeProfileBlock(output.profileBlock), profileBlockIds: blockIds },
          status: "succeeded"
        });
      } catch (error) {
        if (isProfileSectionEmptyError(error)) {
          emptySections.push(section);
          toolCalls.push({
            toolName: "get_role_profile_block",
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, section },
            outputSummary: { section, emptySection: true, profileBlockIds: [] },
            status: "succeeded"
          });
        } else {
          missingProfileSignals.push(`${section} profile block is missing`);
          toolCalls.push({
            toolName: "get_role_profile_block",
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, section },
            outputSummary: { error: summarizeError(error) },
            status: "failed"
          });
        }
      }
    }

    const topicHint = inferTopicHint(input.userMessageText);
    if (topicHint !== undefined) {
      try {
        const output = await callPersonaChatProfileReadTool(this.profileReadTools, "search_topic_profile_block", {
          workspaceId: input.workspaceId,
          roleId: input.targetRoleId,
          ...(input.personaCommitId === undefined ? {} : { personaCommitId: input.personaCommitId }),
          topicHint
        });
        const blockIds = extractProfileBlockIds(output.profileBlock);
        profileBlocks.push(output.profileBlock);
        profileBlockIds.push(...blockIds);
        toolCalls.push({
          toolName: "search_topic_profile_block",
          toolKind: "profile_read",
          inputSummary: { roleId: input.targetRoleId, topicHint },
          outputSummary: { ...summarizeProfileBlock(output.profileBlock), profileBlockIds: blockIds },
          status: "succeeded"
        });
      } catch (error) {
        if (isProfileSectionEmptyError(error)) {
          emptySections.push("topic_memory");
          toolCalls.push({
            toolName: "search_topic_profile_block",
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, topicHint },
            outputSummary: { section: "topic_memory", emptySection: true, profileBlockIds: [] },
            status: "succeeded"
          });
        } else {
          missingProfileSignals.push("topic memory is missing");
          toolCalls.push({
            toolName: "search_topic_profile_block",
            toolKind: "profile_read",
            inputSummary: { roleId: input.targetRoleId, topicHint },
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
      signalSource: "regex_fallback",
      run: {
        strategy: "fixed",
        rounds: 0,
        stopReason: "completed"
      }
    };
  }
}

// Creates registered Persona Chat profile read tool bindings around a read repository.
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
      name: "get_role_profile_block",
      surfaceId: profileReadToolSurfaceIds.get_role_profile_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.get_role_profile_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.getRoleProfileBlock(getRoleProfileBlockInputSchema.parse(input)));
      }
    },
    {
      name: "get_relationship_profile_block",
      surfaceId: profileReadToolSurfaceIds.get_relationship_profile_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.get_relationship_profile_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.getRelationshipProfileBlock(getRelationshipProfileBlockInputSchema.parse(input)));
      }
    },
    {
      name: "search_topic_profile_block",
      surfaceId: profileReadToolSurfaceIds.search_topic_profile_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.search_topic_profile_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.searchTopicProfileBlock(searchTopicProfileBlockInputSchema.parse(input)));
      }
    },
    {
      name: "get_chat_history_block",
      surfaceId: profileReadToolSurfaceIds.get_chat_history_block,
      surface: requireReadToolSurface(profileReadToolSurfaceIds.get_chat_history_block),
      async call(input: unknown): Promise<ProfileReadToolOutput> {
        return profileReadToolOutputSchema.parse(await reader.getChatHistoryBlock(getChatHistoryBlockInputSchema.parse(input)));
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
    userMessage: input.userMessage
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
  const roleProfileUnavailable = includesCoreProfileMiss(input.missingProfileSignals) || emptySections.includes("role_profile");

  if (roleProfileUnavailable || input.retrievedProfileBlockIds.length === 0) {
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

// Finds the existing persisted user message that triggered reply generation.
function requireUserMessage(messages: readonly PersonaChatMessage[], userMessageId: string): PersonaChatMessage {
  const message = messages.find((item) => item.id === userMessageId && item.sender === "user");
  if (message === undefined) {
    throw new Error(`Persona Chat user message '${userMessageId}' was not found.`);
  }

  return message;
}

// Resolves the commit selected by a session or active target head.
function resolveChatCommitId(detail: PersonaChatSessionDetailResponse): string | undefined {
  return detail.session.defaultCommitId ?? detail.targetRole.activeCommitId ?? detail.defaultCommitId;
}

// Resolves the active final reply prompt metadata for persistence, honoring AI_PROMPT_OVERRIDES.
function requirePersonaReplyPrompt(): ProviderPromptTemplateEntry {
  return resolveActivePrompt("persona.reply.generate.v1");
}

// Extracts a conservative topic hint from direct user wording.
function inferTopicHint(userMessageText: string): string | undefined {
  const lower = userMessageText.toLowerCase();
  for (const candidate of ["planning", "communication", "decision", "relationship", "work", "design"]) {
    if (lower.includes(candidate)) {
      return candidate;
    }
  }

  return undefined;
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
