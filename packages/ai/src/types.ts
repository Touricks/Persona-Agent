// Shared constants, id unions, JSON schema value types, and registry entry types for the PersonaMemory AI registry.

export const POLICY_VERSION = "persona-memory-v10-p0";
export const SURFACE_VERSION = "v1";

export const callerContexts = ["persona_chat", "profile_build_workflow", "agent_chat_import", "admin"] as const;
export type CallerContext = (typeof callerContexts)[number];

export const dbWritePermissions = ["none", "trace_only", "workflow_control"] as const;
export type DbWritePermission = (typeof dbWritePermissions)[number];

export const redactionPolicies = ["metadata_only", "redacted_payload", "no_raw_payload"] as const;
export type RedactionPolicy = (typeof redactionPolicies)[number];

export const surfaceRuntimes = ["provider", "backend_tool", "read_tool", "policy_tool", "workflow_tool"] as const;
export type SurfaceRuntime = (typeof surfaceRuntimes)[number];

export const schemaKinds = ["input", "output", "provider_response"] as const;
export type SurfaceSchemaKind = (typeof schemaKinds)[number];

export const modelRoles = ["system", "developer", "user_task"] as const;
export type ProviderPromptModelRole = (typeof modelRoles)[number];

export const reasoningEffortLevels = ["minimal", "low", "medium", "high"] as const;
export type ReasoningEffort = (typeof reasoningEffortLevels)[number];

export const surfaceIds = [
  "source.normalize.v1",
  "source.speaker_binding.readiness.v1",
  "role.participation.classify.v1",
  "profile.extract.messages.read.v1",
  "profile.extract.verify.dryrun.v1",
  "profile.extract.section_signals.emit.v1",
  "profile.merge.patch.v1",
  "persona.version.save.v1",
  "persona.head.update.v1",
  "workflow.trace.write.v1",
  "profile.read.workspace_roles.v1",
  "profile.search.relationship_memory.v1",
  "profile.search.topic_memory.v1",
  "profile.search.decision_memory.v1",
  "persona.chat_sessions.list.v1",
  "persona.chat_messages.read.v1",
  "persona.reply_status.assess.v1",
  "persona.reply_signals.emit.v1",
  "persona.reply.generate.v1",
  "agent_chat.import.v1",
  "persona.chat_session.summarize.v1"
] as const;
export type SurfaceId = (typeof surfaceIds)[number];

export const architectureRequiredSurfaceIds = [
  "profile.merge.patch.v1",
  "persona.version.save.v1",
  "profile.search.relationship_memory.v1",
  "profile.search.topic_memory.v1",
  "profile.search.decision_memory.v1",
  "persona.chat_messages.read.v1",
  "persona.reply_status.assess.v1",
  "persona.reply_signals.emit.v1",
  "persona.reply.generate.v1",
  "agent_chat.import.v1"
] as const satisfies readonly SurfaceId[];

export const deepAgentRequiredSurfaceIds = [
  "profile.read.workspace_roles.v1",
  "profile.search.relationship_memory.v1",
  "profile.search.topic_memory.v1",
  "profile.search.decision_memory.v1",
  "persona.chat_sessions.list.v1",
  "persona.chat_messages.read.v1",
  "persona.reply_signals.emit.v1",
  "source.normalize.v1",
  "source.speaker_binding.readiness.v1",
  "role.participation.classify.v1",
  "profile.merge.patch.v1",
  "persona.version.save.v1",
  "persona.head.update.v1",
  "workflow.trace.write.v1"
] as const satisfies readonly SurfaceId[];

export type JsonSchemaPrimitive = string | number | boolean | null;
export type JsonSchemaValue = JsonSchemaPrimitive | JsonSchemaObject | readonly JsonSchemaValue[];

export interface JsonSchemaObject {
  readonly [key: string]: JsonSchemaValue;
}

export type ProviderPromptTemplateEntry = Readonly<{
  promptTemplateId: string;
  surfaceId: SurfaceId;
  promptVersion: string;
  policyVersion: string;
  modelRole: ProviderPromptModelRole;
  systemPrompt: string;
  taskPrompt: string;
  exampleRefs: readonly string[];
}>;

export type ProviderResponseSchemaEntry = Readonly<{
  schemaId: string;
  surfaceId: SurfaceId;
  schemaVersion: string;
  schemaKind: SurfaceSchemaKind;
  runtimeParserRef: string;
  modelFacing: boolean;
  jsonSchema: JsonSchemaObject;
}>;

export type ToolSurfaceEntry = Readonly<{
  surfaceId: SurfaceId;
  runtime: SurfaceRuntime;
  toolName: string;
  description: string;
  toolVersion: string;
  inputSchemaId: string;
  outputSchemaId: string;
  policyVersion: string;
  promptTemplateId?: string;
  runtimeParserRef: string;
  allowedCallers: readonly CallerContext[];
  dbWritePermission: DbWritePermission;
  redactionPolicy: RedactionPolicy;
}>;

export type DeepAgentConfigEntry = Readonly<{
  configId: string;
  agentName: string;
  agentVersion: string;
  modelRef: "TEXT_ENDPOINT_ID";
  systemPromptTemplateId: string;
  toolSurfaceIds?: readonly SurfaceId[];
  toolAllowlist?: readonly SurfaceId[];
  maxToolRounds?: number;
  runtime?: "fixed" | "langchain";
  recentHistoryTurnsInjected?: number;
  responseSchemaId?: string;
  memoryBackendMode: "postgres_product_truth" | "none";
  checkpointMode: "trace_only" | "none";
  // Per-section output-token and reasoning-effort budgets keyed by profile section value; used by
  // the per-section fan-out extraction agent to size each of the five section calls independently.
  sectionBudgets?: Readonly<Record<string, Readonly<{ maxOutputTokens: number; reasoningEffort: ReasoningEffort }>>>;
}>;

export const profileSectionValues = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"] as const;
export const replyStatusValues = ["answered", "needs_clarification", "insufficient_profile"] as const;
export const replyReasonCodeValues = [
  "ok_profile_context",
  "ambiguous_target_role",
  "ambiguous_counterpart",
  "ambiguous_topic",
  "missing_role_profile",
  "missing_relationship_memory",
  "missing_topic_memory",
  "policy_blocked_from_profile_use"
] as const;
