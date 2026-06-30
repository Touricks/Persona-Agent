// DeepAgent runtime bindings for Persona Chat profile read tool surfaces.
import {
  assessPersonaReplyStatusInputSchema,
  getRelationshipProfileBlockInputSchema,
  getRoleProfileBlockInputSchema,
  listWorkspaceRolesToolInputSchema,
  personaChatFinalOutputSchema,
  personaReplyGenerateInputSchema,
  profileReadToolOutputSchema,
  replyStatusDecisionSchema,
  type AssessPersonaReplyStatusInput,
  searchTopicProfileBlockInputSchema,
  type GetRelationshipProfileBlockInput,
  type GetRoleProfileBlockInput,
  type ListWorkspaceRolesToolInput,
  type PersonaChatFinalOutput,
  type PersonaReplyGenerateInput,
  type PersonaReplyStatus,
  type ProfileReadToolOutput,
  type ReplyStatusDecision,
  type ReplyStatusReasonCode,
  type SearchTopicProfileBlockInput
} from "@persona-memory/contracts";
import { getToolSurface, type SurfaceId, type ToolSurfaceEntry } from "@persona-memory/provider-surface";

export const personaChatProfileReadToolNames = [
  "list_workspace_roles",
  "get_role_profile_block",
  "get_relationship_profile_block",
  "search_topic_profile_block"
] as const;

export type PersonaChatProfileReadToolName = (typeof personaChatProfileReadToolNames)[number];

export type PersonaChatProfileReadToolReader = Readonly<{
  listWorkspaceRoles(input: ListWorkspaceRolesToolInput): Promise<ProfileReadToolOutput>;
  getRoleProfileBlock(input: GetRoleProfileBlockInput): Promise<ProfileReadToolOutput>;
  getRelationshipProfileBlock(input: GetRelationshipProfileBlockInput): Promise<ProfileReadToolOutput>;
  searchTopicProfileBlock(input: SearchTopicProfileBlockInput): Promise<ProfileReadToolOutput>;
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
  userMessage: string;
}>;

const profileReadToolSurfaceIds = {
  list_workspace_roles: "profile.read.workspace_roles.v1",
  get_role_profile_block: "profile.read.role_block.v1",
  get_relationship_profile_block: "profile.read.relationship_block.v1",
  search_topic_profile_block: "profile.read.topic_block.v1"
} as const satisfies Record<PersonaChatProfileReadToolName, SurfaceId>;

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
export function assessPersonaReplyStatus(input: AssessPersonaReplyStatusInput): PersonaReplyStatusToolCall {
  const parsed = assessPersonaReplyStatusInputSchema.parse(input);
  const decision = assessReplyStatusDecision(parsed);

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
    userMessage: input.userMessage
  });
}

// Parses final provider output through the status-free Persona Chat schema.
export function parsePersonaChatFinalOutput(output: unknown): PersonaChatFinalOutput {
  return personaChatFinalOutputSchema.parse(output);
}

// Loads and verifies a provider-surface read tool entry for Persona Chat.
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

// Computes the policy-owned status decision from retrieval and ambiguity signals.
function assessReplyStatusDecision(input: AssessPersonaReplyStatusInput): ReplyStatusDecision {
  if (input.ambiguitySignals.length > 0) {
    const reasonCode = ambiguityReasonCode(input.ambiguitySignals);
    return replyStatusDecisionSchema.parse({
      status: "needs_clarification",
      reasonCode,
      profileBlockIds: input.retrievedProfileBlockIds,
      clarificationSlot: clarificationSlotForReason(reasonCode),
      shortBoundaryNote: input.ambiguitySignals[0]
    });
  }

  if (input.missingProfileSignals.length > 0 || input.retrievedProfileBlockIds.length === 0) {
    const reasonCode = missingProfileReasonCode(input.missingProfileSignals);
    return replyStatusDecisionSchema.parse({
      status: "insufficient_profile",
      reasonCode,
      profileBlockIds: input.retrievedProfileBlockIds,
      shortBoundaryNote: input.missingProfileSignals[0] ?? "No profile blocks were retrieved."
    });
  }

  return replyStatusDecisionSchema.parse({
    status: "answered",
    reasonCode: "ok_profile_context",
    profileBlockIds: input.retrievedProfileBlockIds
  });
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
