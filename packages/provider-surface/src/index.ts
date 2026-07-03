// Provider prompt, JSON schema, tool surface, and DeepAgent registry for PersonaMemory v10.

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

export const surfaceIds = [
  "source.normalize.v1",
  "source.speaker_binding.readiness.v1",
  "role.participation.classify.v1",
  "profile.extract.signal.v1",
  "profile.merge.patch.v1",
  "persona.version.save.v1",
  "persona.head.update.v1",
  "workflow.trace.write.v1",
  "profile.read.workspace_roles.v1",
  "profile.read.role_block.v1",
  "profile.read.relationship_block.v1",
  "profile.read.topic_block.v1",
  "persona.chat_history.read.v1",
  "persona.reply_status.assess.v1",
  "persona.reply_signals.emit.v1",
  "persona.reply.generate.v1",
  "agent_chat.import.v1"
] as const;
export type SurfaceId = (typeof surfaceIds)[number];

export const architectureRequiredSurfaceIds = [
  "profile.extract.signal.v1",
  "profile.merge.patch.v1",
  "persona.version.save.v1",
  "profile.read.role_block.v1",
  "profile.read.relationship_block.v1",
  "profile.read.topic_block.v1",
  "persona.chat_history.read.v1",
  "persona.reply_status.assess.v1",
  "persona.reply_signals.emit.v1",
  "persona.reply.generate.v1",
  "agent_chat.import.v1"
] as const satisfies readonly SurfaceId[];

export const deepAgentRequiredSurfaceIds = [
  "profile.read.workspace_roles.v1",
  "profile.read.role_block.v1",
  "profile.read.relationship_block.v1",
  "profile.read.topic_block.v1",
  "persona.chat_history.read.v1",
  "persona.reply_signals.emit.v1",
  "source.normalize.v1",
  "source.speaker_binding.readiness.v1",
  "role.participation.classify.v1",
  "profile.extract.signal.v1",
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
}>;

const profileSectionValues = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"] as const;
const replyStatusValues = ["answered", "needs_clarification", "insufficient_profile"] as const;
const replyReasonCodeValues = [
  "ok_profile_context",
  "ambiguous_target_role",
  "ambiguous_counterpart",
  "ambiguous_topic",
  "missing_role_profile",
  "missing_relationship_memory",
  "missing_topic_memory",
  "policy_blocked_from_profile_use"
] as const;

export const providerPromptTemplates = [
  {
    promptTemplateId: "prompt.profile.extract.signal.v1",
    surfaceId: "profile.extract.signal.v1",
    promptVersion: "profile-extract-signal-v2",
    policyVersion: POLICY_VERSION,
    modelRole: "system",
    systemPrompt:
      "Extract candidate persona signals from provided conversation evidence. Return only the registered JSON schema and never invent backend ids, role classes, confidence scores, or product truth.",
    taskPrompt:
      "Use source-local speaker labels, quoted evidence, and narrow claims. Every observation must cite a quote, and every evidence messageId must be copied exactly as it appears in the provided messages list. Leave merge, version save, and head movement to backend workflow tools.",
    exampleRefs: ["synthetic.profile_extract.minimal.v1"]
  },
  {
    promptTemplateId: "prompt.persona.reply.generate.v1",
    surfaceId: "persona.reply.generate.v1",
    promptVersion: "persona-reply-generate-v1",
    policyVersion: POLICY_VERSION,
    modelRole: "system",
    systemPrompt:
      "Generate the final Persona Chat message from retrieved ProfileBlock strings and a locked reply-status tool result. Do not output or overwrite reply status.",
    taskPrompt:
      "If status is answered, respond in the target persona style using only retrieved blocks. If clarification is locked, output exactly one concise clarification question that ends with one ? or one ？ and contains no second question mark. If insufficient profile is locked, state the boundary briefly and ask for more profile evidence without inventing facts.",
    exampleRefs: ["synthetic.persona_reply.status_locked.v1"]
  },
  {
    promptTemplateId: "prompt.persona.chat_agent.system.v1",
    surfaceId: "persona.reply_signals.emit.v1",
    promptVersion: "persona-chat-agent-system-v1",
    policyVersion: POLICY_VERSION,
    modelRole: "system",
    systemPrompt:
      "Operate Persona Chat as a bilingual retrieval-first agent. Use only the registered Persona Chat tools, never invent ids, never write product memory, and always emit bounded reply signals through emit_persona_reply_signals before final reply generation.",
    taskPrompt:
      [
        "Tool choice guidance: call list_workspace_roles when a user names another person or when counterpart identity is unclear; call get_role_profile_block for target role_profile/dialogue_style/decision_action; call get_relationship_profile_block when the message names a registered counterpart displayName or asks about the target's relationship with that counterpart; call search_topic_profile_block when the message names a specific topic or Chinese topic phrase; call get_chat_history_block only for older same-session context beyond the injected recent turns.",
        "Signal rules: ambiguitySignals are for unresolved target, counterpart, or topic references such as '那件事' with no usable context; missingProfileSignals are for absent role, relationship, topic, or policy-unsafe profile use. Keep each signal short and concrete. topicHint should be a concise topic phrase or null.",
        "中文示例: 用户说「那件事你怎么看？」且没有可消解上下文时, emit ambiguitySignals=[\"topic is ambiguous\"] and topicHint=null. 用户说「结合李雷的协作关系怎么回应？」且李雷是已注册 counterpart 时, read roles then relationship memory. 用户说「关于项目节奏怎么说？」时, search the topic memory with topicHint=\"项目节奏\"."
      ].join(" "),
    exampleRefs: ["synthetic.persona_chat_agent.tool_loop.v2", "synthetic.persona_chat_agent.zh_signals.v1"]
  },
  {
    promptTemplateId: "prompt.persona.reply.generate.v2",
    surfaceId: "persona.reply.generate.v1",
    promptVersion: "persona-reply-generate-v2",
    policyVersion: POLICY_VERSION,
    modelRole: "system",
    systemPrompt:
      "Generate the final Persona Chat message from retrieved ProfileBlock strings, bounded HistoryBlock strings, and a locked reply-status decision. Do not output or overwrite reply status.",
    taskPrompt:
      "If status is answered, respond in the target persona style using only retrieved profile and history blocks. If clarification is locked, output exactly one concise clarification question that ends with one ? or one ？ and contains no second question mark. If insufficient profile is locked, state the boundary briefly and ask for more profile evidence without inventing facts.",
    exampleRefs: ["synthetic.persona_reply.status_locked.v2"]
  }
] as const satisfies readonly ProviderPromptTemplateEntry[];

export const providerResponseSchemas = [
  schemaEntry("profile.extract.signal.v1", "schema.profile.extract.signal.input.v1", "input", "provider-surface.profileExtractSignalInput", {
    type: "object",
    required: ["profileBuildRunId", "sourceDocumentIds", "targetRoleHints"],
    properties: {
      profileBuildRunId: stringSchema(),
      sourceDocumentIds: arraySchema(stringSchema()),
      targetRoleHints: arraySchema(stringSchema()),
      conversationDigest: stringSchema(),
      policyVersion: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry(
    "profile.extract.signal.v1",
    "schema.profile.extract.signal.output.v1",
    "provider_response",
    "@persona-memory/contracts.profilePatchSignalSchema",
    {
      type: "object",
      required: ["signals"],
      properties: {
        signals: arraySchema(profilePatchSignalJsonSchema()),
        warnings: arraySchema(stringSchema())
      },
      additionalProperties: false
    },
    true
  ),
  schemaEntry("profile.merge.patch.v1", "schema.profile.merge.patch.input.v1", "input", "provider-surface.profileMergePatchInput", {
    type: "object",
    required: ["profileBuildRunId"],
    properties: {
      profileBuildRunId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.merge.patch.v1", "schema.profile.merge.patch.output.v1", "output", "@persona-memory/contracts.profileMergePatchSchema", {
    type: "object",
    required: ["targetRoleId", "verifiedSignalIds", "sectionPatchRefs", "warnings"],
    properties: {
      targetRoleId: stringSchema(),
      verifiedSignalIds: arraySchema(stringSchema()),
      sectionPatchRefs: arraySchema(stringSchema()),
      warnings: arraySchema(stringSchema())
    },
    additionalProperties: false
  }),
  schemaEntry("persona.version.save.v1", "schema.persona.version.save.input.v1", "input", "provider-surface.personaVersionSaveInput", {
    type: "object",
    required: ["profileBuildRunId", "targetRoleId", "idempotencyKey"],
    properties: {
      profileBuildRunId: stringSchema(),
      targetRoleId: stringSchema(),
      idempotencyKey: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("persona.version.save.v1", "schema.persona.version.save.output.v1", "output", "@persona-memory/contracts.personaVersionCommitSchema", {
    type: "object",
    required: ["commitId", "documentHash", "changed"],
    properties: {
      commitId: stringSchema(),
      documentHash: stringSchema(),
      changed: booleanSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.workspace_roles.v1", "schema.profile.read.workspace_roles.input.v1", "input", "provider-surface.listWorkspaceRolesInput", {
    type: "object",
    required: ["workspaceId"],
    properties: {
      workspaceId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.workspace_roles.v1", "schema.profile.read.workspace_roles.output.v1", "output", "@persona-memory/contracts.profileReadToolOutputSchema", {
    type: "object",
    required: ["profileBlock"],
    properties: {
      profileBlock: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.role_block.v1", "schema.profile.read.role_block.input.v1", "input", "provider-surface.getRoleProfileBlockInput", {
    type: "object",
    required: ["workspaceId", "roleId", "section"],
    properties: {
      workspaceId: stringSchema(),
      roleId: stringSchema(),
      personaCommitId: stringSchema(),
      section: enumSchema(["role_profile", "dialogue_style", "decision_action"])
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.role_block.v1", "schema.profile.read.role_block.output.v1", "output", "@persona-memory/contracts.profileReadToolOutputSchema", profileBlockOutputSchema()),
  schemaEntry(
    "profile.read.relationship_block.v1",
    "schema.profile.read.relationship_block.input.v1",
    "input",
    "provider-surface.getRelationshipProfileBlockInput",
    {
      type: "object",
      required: ["workspaceId", "ownerRoleId", "counterpartRoleId"],
      properties: {
        workspaceId: stringSchema(),
        ownerRoleId: stringSchema(),
        counterpartRoleId: stringSchema(),
        personaCommitId: stringSchema()
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "profile.read.relationship_block.v1",
    "schema.profile.read.relationship_block.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  ),
  schemaEntry("profile.read.topic_block.v1", "schema.profile.read.topic_block.input.v1", "input", "provider-surface.searchTopicProfileBlockInput", {
    type: "object",
    required: ["workspaceId", "roleId", "topicHint"],
    properties: {
      workspaceId: stringSchema(),
      roleId: stringSchema(),
      topicHint: stringSchema(),
      personaCommitId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.topic_block.v1", "schema.profile.read.topic_block.output.v1", "output", "@persona-memory/contracts.profileReadToolOutputSchema", profileBlockOutputSchema()),
  schemaEntry(
    "persona.chat_history.read.v1",
    "schema.persona.chat_history.read.input.v1",
    "input",
    "@persona-memory/contracts.getChatHistoryBlockInputSchema",
    {
      type: "object",
      required: ["workspaceId", "sessionId"],
      properties: {
        workspaceId: stringSchema(),
        sessionId: stringSchema(),
        beforeMessageId: stringSchema(),
        limit: { type: "integer", minimum: 1, maximum: 50 }
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "persona.chat_history.read.v1",
    "schema.persona.chat_history.read.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  ),
  schemaEntry(
    "persona.reply_status.assess.v1",
    "schema.persona.reply_status.assess.input.v1",
    "input",
    "@persona-memory/contracts.assessPersonaReplyStatusInputSchema",
    {
      type: "object",
      required: [
        "workspaceId",
        "sessionId",
        "userMessageId",
        "resolvedRoleIds",
        "retrievedProfileBlockIds",
        "questionOrMessage",
        "ambiguitySignals",
        "missingProfileSignals"
      ],
      properties: {
        workspaceId: stringSchema(),
        sessionId: stringSchema(),
        userMessageId: stringSchema(),
        resolvedRoleIds: arraySchema(stringSchema()),
        retrievedProfileBlockIds: arraySchema(stringSchema()),
        questionOrMessage: stringSchema(),
        ambiguitySignals: arraySchema(stringSchema()),
        missingProfileSignals: arraySchema(stringSchema())
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "persona.reply_status.assess.v1",
    "schema.persona.reply_status.assess.output.v1",
    "output",
    "@persona-memory/contracts.replyStatusDecisionSchema",
    replyStatusDecisionSchema()
  ),
  schemaEntry(
    "persona.reply_signals.emit.v1",
    "schema.persona.reply_signals.emit.input.v1",
    "input",
    "@persona-memory/contracts.personaReplySignalsSchema",
    personaReplySignalsJsonSchema(),
    true
  ),
  schemaEntry(
    "persona.reply_signals.emit.v1",
    "schema.persona.reply_signals.emit.output.v1",
    "output",
    "@persona-memory/contracts.personaReplySignalsSchema",
    personaReplySignalsJsonSchema()
  ),
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.input.v1",
    "input",
    "@persona-memory/contracts.personaReplyGenerateInputSchema",
    {
      type: "object",
      required: ["lockedReplyStatus", "profileBlocks", "userMessage"],
      properties: {
        lockedReplyStatus: enumSchema(replyStatusValues),
        profileBlocks: arraySchema(stringSchema()),
        userMessage: stringSchema()
      },
      additionalProperties: false
    },
    true
  ),
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.input.v2",
    "input",
    "@persona-memory/contracts.personaReplyGenerateInputSchema",
    personaReplyGenerateInputV2JsonSchema(),
    true
  ),
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.output.v1",
    "provider_response",
    "@persona-memory/contracts.personaChatFinalOutputSchema",
    personaChatFinalOutputSchema(),
    true
  ),
  schemaEntry("source.normalize.v1", "schema.source.normalize.input.v1", "input", "provider-surface.normalizeConversationSourceInput", sourceDocumentOnlyInputSchema()),
  schemaEntry("source.normalize.v1", "schema.source.normalize.output.v1", "output", "provider-surface.normalizeConversationSourceOutput", readinessOutputSchema("normalized")),
  schemaEntry(
    "source.speaker_binding.readiness.v1",
    "schema.source.speaker_binding.readiness.input.v1",
    "input",
    "provider-surface.bindSourceSpeakersInput",
    sourceDocumentOnlyInputSchema()
  ),
  schemaEntry(
    "source.speaker_binding.readiness.v1",
    "schema.source.speaker_binding.readiness.output.v1",
    "output",
    "provider-surface.bindingReadinessOutput",
    readinessOutputSchema("bindingsReady")
  ),
  schemaEntry("role.participation.classify.v1", "schema.role.participation.classify.input.v1", "input", "provider-surface.classifyRoleParticipationInput", {
    type: "object",
    required: ["workspaceId"],
    properties: {
      workspaceId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("role.participation.classify.v1", "schema.role.participation.classify.output.v1", "output", "provider-surface.roleClassResultOutput", {
    type: "object",
    required: ["roleClassSummary"],
    properties: {
      roleClassSummary: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("persona.head.update.v1", "schema.persona.head.update.input.v1", "input", "provider-surface.updatePersonaHeadInput", {
    type: "object",
    required: ["targetRoleId", "commitId", "reason", "idempotencyKey"],
    properties: {
      targetRoleId: stringSchema(),
      commitId: stringSchema(),
      reason: enumSchema(["profile_merge_finalize"]),
      idempotencyKey: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("persona.head.update.v1", "schema.persona.head.update.output.v1", "output", "@persona-memory/contracts.personaHeadSchema", {
    type: "object",
    required: ["activeCommitId", "headUpdated"],
    properties: {
      activeCommitId: stringSchema(),
      headUpdated: booleanSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("workflow.trace.write.v1", "schema.workflow.trace.write.input.v1", "input", "provider-surface.writeTraceInput", {
    type: "object",
    required: ["scope", "scopeId", "summary"],
    properties: {
      scope: stringSchema(),
      scopeId: stringSchema(),
      summary: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("workflow.trace.write.v1", "schema.workflow.trace.write.output.v1", "output", "provider-surface.traceWriteResultOutput", {
    type: "object",
    required: ["traceWritten"],
    properties: {
      traceWritten: booleanSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("agent_chat.import.v1", "schema.agent_chat.import.input.v1", "input", "@persona-memory/contracts.importAgentChatTranscriptPayloadSchema", {
    type: "object",
    required: ["workspaceId", "sessionId", "sourceDocumentId", "allowedUpdateOwnerRoleId", "policyVersion", "promptVersion"],
    properties: {
      workspaceId: stringSchema(),
      sessionId: stringSchema(),
      sourceDocumentId: stringSchema(),
      allowedUpdateOwnerRoleId: stringSchema(),
      retentionPolicy: enumSchema(["discard_after_successful_merge"]),
      policyVersion: stringSchema(),
      promptVersion: stringSchema(),
      modelRef: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("agent_chat.import.v1", "schema.agent_chat.import.output.v1", "output", "@persona-memory/contracts.agentChatTranscriptImportResultSchema", {
    type: "object",
    required: ["sourceDocument", "profileBuild", "importPolicy"],
    properties: {
      sourceDocument: {
        type: "object",
        required: ["id", "sourceKind"],
        properties: {
          id: stringSchema(),
          sourceKind: enumSchema(["agent_chat_transcript"])
        },
        additionalProperties: true
      },
      profileBuild: {
        type: "object",
        required: ["run", "outbox"],
        properties: {
          run: {
            type: "object",
            required: ["id", "targetRoleIds", "contextRoleIds", "status"],
            properties: {
              id: stringSchema(),
              targetRoleIds: arraySchema(stringSchema()),
              contextRoleIds: arraySchema(stringSchema()),
              status: stringSchema()
            },
            additionalProperties: true
          },
          outbox: {
            type: "object",
            required: ["id", "queueName", "jobName", "jobId"],
            properties: {
              id: stringSchema(),
              queueName: enumSchema(["profile-build"]),
              jobName: enumSchema(["start_profile_build"]),
              jobId: stringSchema()
            },
            additionalProperties: true
          }
        },
        additionalProperties: true
      },
      importPolicy: enumSchema(["user_messages_only_with_agent_context"])
    },
    additionalProperties: false
  })
] as const satisfies readonly ProviderResponseSchemaEntry[];

export const toolSurfaces = [
  workflowTool("source.normalize.v1", "normalize_conversation_source", "schema.source.normalize.input.v1", "schema.source.normalize.output.v1", "provider-surface.normalizeConversationSourceOutput", "redacted_payload"),
  workflowTool(
    "source.speaker_binding.readiness.v1",
    "bind_source_speakers",
    "schema.source.speaker_binding.readiness.input.v1",
    "schema.source.speaker_binding.readiness.output.v1",
    "provider-surface.bindingReadinessOutput",
    "metadata_only"
  ),
  workflowTool(
    "role.participation.classify.v1",
    "classify_role_participation",
    "schema.role.participation.classify.input.v1",
    "schema.role.participation.classify.output.v1",
    "provider-surface.roleClassResultOutput",
    "metadata_only"
  ),
  providerTool(
    "profile.extract.signal.v1",
    "extract_profile_patch",
    "schema.profile.extract.signal.input.v1",
    "schema.profile.extract.signal.output.v1",
    "@persona-memory/contracts.profilePatchSignalSchema",
    "prompt.profile.extract.signal.v1"
  ),
  workflowTool(
    "profile.merge.patch.v1",
    "merge_profile_patch",
    "schema.profile.merge.patch.input.v1",
    "schema.profile.merge.patch.output.v1",
    "@persona-memory/contracts.profileMergePatchSchema",
    "redacted_payload"
  ),
  workflowTool(
    "persona.version.save.v1",
    "save_persona_version",
    "schema.persona.version.save.input.v1",
    "schema.persona.version.save.output.v1",
    "@persona-memory/contracts.personaVersionCommitSchema",
    "metadata_only"
  ),
  workflowTool(
    "persona.head.update.v1",
    "update_persona_head",
    "schema.persona.head.update.input.v1",
    "schema.persona.head.update.output.v1",
    "@persona-memory/contracts.personaHeadSchema",
    "metadata_only"
  ),
  workflowTool(
    "workflow.trace.write.v1",
    "write_trace",
    "schema.workflow.trace.write.input.v1",
    "schema.workflow.trace.write.output.v1",
    "provider-surface.traceWriteResultOutput",
    "metadata_only"
  ),
  readTool(
    "profile.read.workspace_roles.v1",
    "list_workspace_roles",
    "schema.profile.read.workspace_roles.input.v1",
    "schema.profile.read.workspace_roles.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.read.role_block.v1",
    "get_role_profile_block",
    "schema.profile.read.role_block.input.v1",
    "schema.profile.read.role_block.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.read.relationship_block.v1",
    "get_relationship_profile_block",
    "schema.profile.read.relationship_block.input.v1",
    "schema.profile.read.relationship_block.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.read.topic_block.v1",
    "search_topic_profile_block",
    "schema.profile.read.topic_block.input.v1",
    "schema.profile.read.topic_block.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "persona.chat_history.read.v1",
    "get_chat_history_block",
    "schema.persona.chat_history.read.input.v1",
    "schema.persona.chat_history.read.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  policyTool(
    "persona.reply_status.assess.v1",
    "assess_persona_reply_status",
    "schema.persona.reply_status.assess.input.v1",
    "schema.persona.reply_status.assess.output.v1",
    "@persona-memory/contracts.replyStatusDecisionSchema"
  ),
  policyTool(
    "persona.reply_signals.emit.v1",
    "emit_persona_reply_signals",
    "schema.persona.reply_signals.emit.input.v1",
    "schema.persona.reply_signals.emit.output.v1",
    "@persona-memory/contracts.personaReplySignalsSchema"
  ),
  providerTool(
    "persona.reply.generate.v1",
    "generate_persona_reply",
    "schema.persona.reply.generate.input.v1",
    "schema.persona.reply.generate.output.v1",
    "@persona-memory/contracts.personaChatFinalOutputSchema",
    "prompt.persona.reply.generate.v1",
    ["persona_chat"]
  ),
  workflowTool(
    "agent_chat.import.v1",
    "import_agent_chat_transcript",
    "schema.agent_chat.import.input.v1",
    "schema.agent_chat.import.output.v1",
    "provider-surface.agentChatImportOutput",
    "redacted_payload",
    ["agent_chat_import", "admin"]
  )
] as const satisfies readonly ToolSurfaceEntry[];

export const deepAgentConfigs: readonly DeepAgentConfigEntry[] = [
  {
    configId: "deepagent.persona_chat_orchestrator.v1",
    agentName: "PersonaChatOrchestrator",
    agentVersion: SURFACE_VERSION,
    modelRef: "TEXT_ENDPOINT_ID",
    systemPromptTemplateId: "prompt.persona.chat_agent.system.v1",
    maxToolRounds: 6,
    toolAllowlist: [
      "profile.read.workspace_roles.v1",
      "profile.read.role_block.v1",
      "profile.read.relationship_block.v1",
      "profile.read.topic_block.v1",
      "persona.chat_history.read.v1",
      "persona.reply_signals.emit.v1"
    ],
    runtime: "fixed",
    recentHistoryTurnsInjected: 10,
    memoryBackendMode: "postgres_product_truth",
    checkpointMode: "trace_only"
  },
  {
    configId: "deepagent.profile_build_workflow.v1",
    agentName: "ProfileBuildWorkflowAgent",
    agentVersion: SURFACE_VERSION,
    modelRef: "TEXT_ENDPOINT_ID",
    systemPromptTemplateId: "prompt.profile.extract.signal.v1",
    toolSurfaceIds: [
      "source.normalize.v1",
      "source.speaker_binding.readiness.v1",
      "role.participation.classify.v1",
      "profile.extract.signal.v1",
      "profile.merge.patch.v1",
      "persona.version.save.v1",
      "persona.head.update.v1",
      "workflow.trace.write.v1"
    ],
    responseSchemaId: "schema.profile.extract.signal.output.v1",
    memoryBackendMode: "postgres_product_truth",
    checkpointMode: "trace_only"
  }
] as const;

// Returns all registered provider prompt templates.
export function listProviderPromptTemplates(): readonly ProviderPromptTemplateEntry[] {
  return providerPromptTemplates;
}

// Returns the provider prompt template for a stable prompt id.
export function getProviderPromptTemplate(promptTemplateId: string): ProviderPromptTemplateEntry | undefined {
  return providerPromptTemplates.find((entry) => entry.promptTemplateId === promptTemplateId);
}

// Returns all registered surface schemas.
export function listProviderResponseSchemas(): readonly ProviderResponseSchemaEntry[] {
  return providerResponseSchemas;
}

// Returns a registered schema entry by stable schema id.
export function getProviderResponseSchema(schemaId: string): ProviderResponseSchemaEntry | undefined {
  return providerResponseSchemas.find((entry) => entry.schemaId === schemaId);
}

// Returns all registered tool surfaces.
export function listToolSurfaces(): readonly ToolSurfaceEntry[] {
  return toolSurfaces;
}

// Returns a registered tool surface by stable surface id.
export function getToolSurface(surfaceId: SurfaceId): ToolSurfaceEntry | undefined {
  return toolSurfaces.find((entry) => entry.surfaceId === surfaceId);
}

// Returns all registered DeepAgent configs.
export function listDeepAgentConfigs(): readonly DeepAgentConfigEntry[] {
  return deepAgentConfigs;
}

// Returns a registered DeepAgent config by stable config id.
export function getDeepAgentConfig(configId: string): DeepAgentConfigEntry | undefined {
  return deepAgentConfigs.find((entry) => entry.configId === configId);
}

// Checks whether a caller context is allowed to use a surface.
export function isCallerAllowed(surfaceId: SurfaceId, caller: CallerContext): boolean {
  return getToolSurface(surfaceId)?.allowedCallers.includes(caller) ?? false;
}

// Returns a registry validation report suitable for startup checks and tests.
export function validateProviderSurfaceRegistry(): { valid: boolean; issues: string[] } {
  const issues = [
    ...findDuplicateValues(toolSurfaces.map((entry) => entry.surfaceId)).map((surfaceId) => `Duplicate surface id: ${surfaceId}`),
    ...findMissingSurfaces(architectureRequiredSurfaceIds),
    ...findMissingSurfaces(deepAgentRequiredSurfaceIds),
    ...findMissingPromptRefs(),
    ...findMissingSchemaRefs(),
    ...findMutablePromptReferences(),
    ...findWorkflowChatLeaks(),
    ...findFinalReplyStatusLeaks()
  ];

  return { valid: issues.length === 0, issues };
}

// Creates one provider-surface schema entry.
function schemaEntry(
  surfaceId: SurfaceId,
  schemaId: string,
  schemaKind: SurfaceSchemaKind,
  runtimeParserRef: string,
  jsonSchema: JsonSchemaObject,
  modelFacing = false
): ProviderResponseSchemaEntry {
  return {
    schemaId,
    surfaceId,
    schemaVersion: SURFACE_VERSION,
    schemaKind,
    runtimeParserRef,
    modelFacing,
    jsonSchema
  };
}

// Creates a workflow-control tool entry with controlled write permission.
function workflowTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string,
  redactionPolicy: RedactionPolicy,
  allowedCallers: readonly CallerContext[] = ["profile_build_workflow", "admin"]
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "workflow_tool",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    runtimeParserRef,
    allowedCallers,
    dbWritePermission: "workflow_control",
    redactionPolicy
  };
}

// Creates a provider-backed tool entry that writes only trace metadata.
function providerTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string,
  promptTemplateId: string,
  allowedCallers: readonly CallerContext[] = ["profile_build_workflow", "admin"]
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "provider",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    promptTemplateId,
    runtimeParserRef,
    allowedCallers,
    dbWritePermission: "trace_only",
    redactionPolicy: "redacted_payload"
  };
}

// Creates a read-only profile tool entry for Persona Chat retrieval.
function readTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "read_tool",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    runtimeParserRef,
    allowedCallers: ["persona_chat", "admin"],
    dbWritePermission: "none",
    redactionPolicy: "metadata_only"
  };
}

// Creates the reply-status policy tool entry.
function policyTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "policy_tool",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    runtimeParserRef,
    allowedCallers: ["persona_chat", "admin"],
    dbWritePermission: "trace_only",
    redactionPolicy: "metadata_only"
  };
}

// Provides repository-owned model-facing descriptions for registered surfaces.
function surfaceDescription(surfaceId: SurfaceId, toolName: string): string {
  switch (surfaceId) {
    case "profile.read.workspace_roles.v1":
      return "List target and context roles in the workspace so Persona Chat can resolve named people and counterpart role ids before deeper reads.";
    case "profile.read.role_block.v1":
      return "Read one target-owned role profile section by roleId, section, and optional commit id; use this for core persona, dialogue style, or decision/action context.";
    case "profile.read.relationship_block.v1":
      return "Read target-owned relationship memory for a registered counterpart role; use only after resolving the counterpart role id from workspace roles.";
    case "profile.read.topic_block.v1":
      return "Search target-owned topic memory by concise topicHint, including Chinese topic phrases that appear in the user's message.";
    case "persona.chat_history.read.v1":
      return "Read older same-session chat history before a message cursor when injected recent turns are insufficient.";
    case "persona.reply_signals.emit.v1":
      return "Emit bounded ambiguitySignals, missingProfileSignals, and topicHint for the policy-owned reply-status decision; this tool does not decide status.";
    default:
      return `${toolName} surface for ${surfaceId}.`;
  }
}

// Builds a string JSON schema node.
function stringSchema(): JsonSchemaObject {
  return { type: "string", minLength: 1 };
}

// Builds a boolean JSON schema node.
function booleanSchema(): JsonSchemaObject {
  return { type: "boolean" };
}

// Builds an enum JSON schema node from a readonly string list.
function enumSchema(values: readonly string[]): JsonSchemaObject {
  return { type: "string", enum: values };
}

// Builds an array JSON schema node.
function arraySchema(items: JsonSchemaObject): JsonSchemaObject {
  return { type: "array", items };
}

// Builds the profile extraction signal response schema body.
function profilePatchSignalJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["targetRoleHint", "section", "observations"],
    properties: {
      targetRoleHint: stringSchema(),
      section: enumSchema(profileSectionValues),
      observations: arraySchema(candidateObservationJsonSchema()),
      warnings: arraySchema(stringSchema())
    },
    additionalProperties: false
  };
}

// Builds the candidate observation model-facing schema body.
function candidateObservationJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["claim", "evidencePointers"],
    properties: {
      claim: stringSchema(),
      evidencePointers: arraySchema(candidateEvidencePointerJsonSchema()),
      scopeHint: {
        type: "object",
        properties: {
          topicLabel: stringSchema(),
          counterpartSpeakerLabel: stringSchema(),
          situationLabel: stringSchema()
        },
        additionalProperties: false
      }
    },
    additionalProperties: false
  };
}

// Builds the candidate evidence pointer model-facing schema body.
function candidateEvidencePointerJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["messageId", "quote"],
    properties: {
      messageId: stringSchema(),
      quote: stringSchema(),
      role: enumSchema(["support", "counter"])
    },
    additionalProperties: false
  };
}

// Builds the string ProfileBlock tool output wrapper.
function profileBlockOutputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["profileBlock"],
    properties: {
      profileBlock: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds the reply-status decision tool output schema body.
function replyStatusDecisionSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["status", "reasonCode", "signalSource", "profileBlockIds"],
    properties: {
      status: enumSchema(replyStatusValues),
      reasonCode: enumSchema(replyReasonCodeValues),
      signalSource: enumSchema(["model", "regex_fallback"]),
      profileBlockIds: arraySchema(stringSchema()),
      clarificationSlot: enumSchema(["target_role", "counterpart_role", "topic"]),
      shortBoundaryNote: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds the bounded reply-signal policy-tool schema body.
function personaReplySignalsJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["ambiguitySignals", "missingProfileSignals", "topicHint"],
    properties: {
      ambiguitySignals: { type: "array", items: { type: "string", minLength: 1, maxLength: 240 }, maxItems: 10 },
      missingProfileSignals: { type: "array", items: { type: "string", minLength: 1, maxLength: 240 }, maxItems: 10 },
      topicHint: { anyOf: [{ type: "string", minLength: 1, maxLength: 120 }, { type: "null" }] }
    },
    additionalProperties: false
  };
}

// Builds the v2 final-reply input schema that includes bounded chat history blocks.
function personaReplyGenerateInputV2JsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["lockedReplyStatus", "profileBlocks", "historyBlocks", "userMessage"],
    properties: {
      lockedReplyStatus: enumSchema(replyStatusValues),
      profileBlocks: arraySchema(stringSchema()),
      historyBlocks: { type: "array", items: stringSchema(), maxItems: 20 },
      userMessage: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds the final reply provider response schema body.
function personaChatFinalOutputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["messageText"],
    properties: {
      messageText: stringSchema(),
      optionalActionHint: enumSchema(["ask_user_to_clarify", "suggest_more_conversation_import"])
    },
    additionalProperties: false
  };
}

// Builds source-document-only workflow input schema bodies.
function sourceDocumentOnlyInputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["sourceDocumentId"],
    properties: {
      sourceDocumentId: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds a small readiness output schema for workflow-control tools.
function readinessOutputSchema(flagName: string): JsonSchemaObject {
  return {
    type: "object",
    required: [flagName],
    properties: {
      [flagName]: booleanSchema(),
      warningCount: { type: "integer", minimum: 0 }
    },
    additionalProperties: false
  };
}

// Finds duplicate string values while preserving the duplicate value once.
function findDuplicateValues(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
    }
    seen.add(value);
  }

  return [...duplicates].sort();
}

// Finds required surface ids missing from the active tool registry.
function findMissingSurfaces(requiredSurfaceIds: readonly SurfaceId[]): string[] {
  const registered = new Set(toolSurfaces.map((entry) => entry.surfaceId));
  return requiredSurfaceIds
    .filter((surfaceId) => !registered.has(surfaceId))
    .map((surfaceId) => `Missing required surface id: ${surfaceId}`);
}

// Finds prompt template references that do not resolve inside this repository.
function findMissingPromptRefs(): string[] {
  const promptIds = new Set<string>(providerPromptTemplates.map((entry) => entry.promptTemplateId));
  const toolIssues = toolSurfaces
    .filter((entry) => entry.promptTemplateId !== undefined && !promptIds.has(entry.promptTemplateId))
    .map((entry) => `Missing prompt template for surface: ${entry.surfaceId}`);
  const configIssues = deepAgentConfigs
    .filter((entry) => !promptIds.has(entry.systemPromptTemplateId))
    .map((entry) => `Missing config prompt template: ${entry.configId}`);

  return [...toolIssues, ...configIssues];
}

// Finds schema references that do not resolve inside this repository.
function findMissingSchemaRefs(): string[] {
  const schemaIds = new Set<string>(providerResponseSchemas.map((entry) => entry.schemaId));
  const toolIssues = toolSurfaces
    .flatMap((entry) => [entry.inputSchemaId, entry.outputSchemaId].map((schemaId) => ({ surfaceId: entry.surfaceId, schemaId })))
    .filter((entry) => !schemaIds.has(entry.schemaId))
    .map((entry) => `Missing schema ${entry.schemaId} for surface: ${entry.surfaceId}`);
  const configIssues = deepAgentConfigs
    .filter((entry) => entry.responseSchemaId !== undefined && !schemaIds.has(entry.responseSchemaId))
    .map((entry) => `Missing config response schema: ${entry.configId}`);

  return [...toolIssues, ...configIssues];
}

// Finds mutable external prompt references forbidden by the registry policy.
function findMutablePromptReferences(): string[] {
  const mutablePattern = /\b(latest|prod|production|external:|provider-console|prompt-hub)\b/i;
  const promptIssues = providerPromptTemplates
    .filter((entry) => mutablePattern.test(entry.promptTemplateId) || mutablePattern.test(entry.promptVersion))
    .map((entry) => `Mutable prompt reference: ${entry.promptTemplateId}`);
  const configIssues = deepAgentConfigs
    .filter((entry) => mutablePattern.test(entry.systemPromptTemplateId))
    .map((entry) => `Mutable config prompt reference: ${entry.configId}`);

  return [...promptIssues, ...configIssues];
}

// Finds workflow-control surfaces accidentally exposed to ordinary Persona Chat.
function findWorkflowChatLeaks(): string[] {
  return toolSurfaces
    .filter((entry) => entry.dbWritePermission === "workflow_control" && entry.allowedCallers.includes("persona_chat"))
    .map((entry) => `Workflow surface exposed to persona_chat: ${entry.surfaceId}`);
}

// Finds final reply schemas that allow reply status to be model-authored.
function findFinalReplyStatusLeaks(): string[] {
  const finalReplySchema = getProviderResponseSchema("schema.persona.reply.generate.output.v1");
  const properties = finalReplySchema?.jsonSchema.properties;
  if (typeof properties === "object" && properties !== null && !Array.isArray(properties) && "replyStatus" in properties) {
    return ["Final reply schema contains replyStatus"];
  }

  return [];
}
