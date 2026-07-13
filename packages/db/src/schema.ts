// Drizzle table schema inventory for PersonaMemory v10 PostgreSQL product truth.
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const emptyArrayJson = sql`'[]'::jsonb`;
const emptyObjectJson = sql`'{}'::jsonb`;

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex("users_email_idx").on(table.email)]
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("sessions_user_idx").on(table.userId)]
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    displayName: text("display_name").notNull(),
    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("workspaces_last_activity_idx").on(table.lastActivityAt, table.createdAt),
    index("workspaces_owner_idx").on(table.ownerId)
  ]
);

export const workspaceRoles = pgTable(
  "workspace_roles",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    note: text("note").notNull().default(""),
    aliases: jsonb("aliases").notNull().default(emptyArrayJson),
    profileClass: text("profile_class").notNull(),
    // E5: separates the user's own persona model (user_self, one per workspace, partial unique
    // index in SQL) from imported character personas.
    identityKind: text("identity_kind").notNull().default("imported"),
    roleMetadata: jsonb("role_metadata").notNull().default(emptyObjectJson),
    // ADR-020: sticky Transfer provenance; NULL for locally created roles (never backfilled).
    originWorkspaceId: text("origin_workspace_id"),
    originRoleId: text("origin_role_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("workspace_roles_workspace_display_name_idx").on(table.workspaceId, table.displayName),
    index("workspace_roles_workspace_idx").on(table.workspaceId),
    index("workspace_roles_class_idx").on(table.workspaceId, table.profileClass),
    index("workspace_roles_origin_idx")
      .on(table.workspaceId, table.originWorkspaceId, table.originRoleId)
      .where(sql`origin_workspace_id IS NOT NULL`)
  ]
);

export const sourceDocuments = pgTable(
  "source_documents",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceKind: text("source_kind").notNull(),
    filename: text("filename"),
    rawTextHash: text("raw_text_hash").notNull(),
    storageUri: text("storage_uri"),
    retentionPolicy: text("retention_policy").notNull(),
    parseStatus: text("parse_status").notNull(),
    lifecycleStatus: text("lifecycle_status").notNull(),
    sourceManifest: jsonb("source_manifest").notNull().default(emptyObjectJson),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("source_documents_workspace_idx").on(table.workspaceId, table.createdAt),
    index("source_documents_kind_idx").on(table.workspaceId, table.sourceKind)
  ]
);

export const sourceSpeakers = pgTable(
  "source_speakers",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
    sourceSpeakerLabel: text("source_speaker_label").notNull(),
    sampleText: text("sample_text"),
    messageCount: integer("message_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("source_speakers_source_label_idx").on(table.sourceDocumentId, table.sourceSpeakerLabel),
    index("source_speakers_workspace_idx").on(table.workspaceId)
  ]
);

export const speakerRoleBindings = pgTable(
  "speaker_role_bindings",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
    sourceSpeakerId: text("source_speaker_id").notNull().references(() => sourceSpeakers.id, { onDelete: "cascade" }),
    workspaceRoleId: text("workspace_role_id").references(() => workspaceRoles.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    status: text("status").notNull(),
    confirmedByUser: boolean("confirmed_by_user").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("speaker_bindings_source_speaker_status_idx").on(table.sourceDocumentId, table.sourceSpeakerId, table.status),
    index("speaker_bindings_workspace_source_idx").on(table.workspaceId, table.sourceDocumentId),
    index("speaker_bindings_role_idx").on(table.workspaceId, table.workspaceRoleId)
  ]
);

export const sourceSpeakerBindingDrafts = pgTable(
  "source_speaker_binding_drafts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
    sourceSpeakerId: text("source_speaker_id").notNull().references(() => sourceSpeakers.id, { onDelete: "cascade" }),
    decision: text("decision").notNull(),
    workspaceRoleId: text("workspace_role_id").references(() => workspaceRoles.id, { onDelete: "set null" }),
    displayName: text("display_name"),
    note: text("note").notNull().default(""),
    originSourceSpeakerId: text("origin_source_speaker_id").references(() => sourceSpeakers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("speaker_binding_drafts_speaker_idx").on(table.sourceSpeakerId),
    index("speaker_binding_drafts_source_idx").on(table.workspaceId, table.sourceDocumentId)
  ]
);

export const canonicalConversationMessages = pgTable(
  "canonical_conversation_messages",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
    sourceMessageId: text("source_message_id").notNull(),
    orderIndex: integer("order_index").notNull(),
    timestamp: timestamp("timestamp", { withTimezone: true }),
    sourceSpeakerLabel: text("source_speaker_label").notNull(),
    text: text("text").notNull(),
    replyTo: jsonb("reply_to").notNull().default(emptyArrayJson),
    sourceSpan: jsonb("source_span").notNull().default(emptyObjectJson),
    parserQuality: text("parser_quality"),
    messageType: text("message_type").notNull(),
    // E5/ADR-003 A2: authoritative provenance — synthetic persona speech is context only, never evidence.
    origin: text("origin").notNull().default("human"),
    retentionExpiresAt: timestamp("retention_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("canonical_messages_source_message_idx").on(table.sourceDocumentId, table.sourceMessageId),
    index("canonical_messages_workspace_source_idx").on(table.workspaceId, table.sourceDocumentId, table.orderIndex)
  ]
);

export const importQualityReports = pgTable(
  "import_quality_reports",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
    report: jsonb("report").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex("import_quality_reports_source_idx").on(table.sourceDocumentId)]
);

export const profileBuildRuns = pgTable(
  "profile_build_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentIds: jsonb("source_document_ids").notNull(),
    targetRoleIds: jsonb("target_role_ids").notNull(),
    contextRoleIds: jsonb("context_role_ids").notNull().default(emptyArrayJson),
    otherRoleIds: jsonb("other_role_ids").notNull().default(emptyArrayJson),
    status: text("status").notNull(),
    policyVersion: text("policy_version").notNull(),
    promptVersion: text("prompt_version").notNull(),
    modelRef: text("model_ref"),
    resultSummary: jsonb("result_summary").notNull().default(emptyObjectJson),
    warnings: jsonb("warnings").notNull().default(emptyArrayJson),
    // Task 086 running lease (operator/runtime state; never mapped into a run DTO): the worker renewal
    // timer stamps these on the running run and the API sweeper reclaims an expired lease as failed.
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    leaseOwner: text("lease_owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("profile_build_runs_workspace_idx").on(table.workspaceId, table.createdAt),
    uniqueIndex("profile_build_runs_workspace_single_flight_idx")
      .on(table.workspaceId)
      .where(sql`status IN ('queued','running')`)
  ]
);

export const profileBuildSteps = pgTable(
  "profile_build_steps",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    profileBuildRunId: text("profile_build_run_id").notNull().references(() => profileBuildRuns.id, { onDelete: "cascade" }),
    stepName: text("step_name").notNull(),
    status: text("status").notNull(),
    inputRef: jsonb("input_ref").notNull().default(emptyObjectJson),
    outputSummary: jsonb("output_summary").notNull().default(emptyObjectJson),
    errorSummary: jsonb("error_summary"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("profile_build_steps_run_idx").on(table.profileBuildRunId, table.createdAt)]
);

export const providerTraces = pgTable(
  "provider_traces",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    profileBuildRunId: text("profile_build_run_id").references(() => profileBuildRuns.id, { onDelete: "set null" }),
    providerSurfaceId: text("provider_surface_id").notNull(),
    promptTemplateId: text("prompt_template_id").notNull(),
    jsonSchemaId: text("json_schema_id").notNull(),
    policyVersion: text("policy_version").notNull(),
    modelRef: text("model_ref"),
    requestHash: text("request_hash").notNull(),
    redactedRequest: jsonb("redacted_request").notNull().default(emptyObjectJson),
    redactedResponse: jsonb("redacted_response"),
    parseStatus: text("parse_status").notNull(),
    rejectionReason: text("rejection_reason"),
    tokenUsage: jsonb("token_usage"),
    latencyMs: integer("latency_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("provider_traces_workspace_idx").on(table.workspaceId, table.createdAt),
    index("provider_traces_run_idx").on(table.profileBuildRunId)
  ]
);

export const evidenceRefs = pgTable(
  "evidence_refs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sourceDocumentId: text("source_document_id").notNull().references(() => sourceDocuments.id, { onDelete: "cascade" }),
    canonicalMessageId: text("canonical_message_id").references(() => canonicalConversationMessages.id, { onDelete: "set null" }),
    sourceMessageId: text("source_message_id").notNull(),
    speakerRoleId: text("speaker_role_id").references(() => workspaceRoles.id, { onDelete: "set null" }),
    quote: text("quote").notNull(),
    sourceSpan: jsonb("source_span").notNull().default(emptyObjectJson),
    quoteMatchStatus: text("quote_match_status").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    timestamp: timestamp("timestamp", { withTimezone: true }),
    retentionExpiresAt: timestamp("retention_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("evidence_refs_workspace_idx").on(table.workspaceId, table.sourceDocumentId),
    index("evidence_refs_dedupe_idx").on(table.workspaceId, table.dedupeKey)
  ]
);

export const observationRecords = pgTable(
  "observation_records",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    profileBuildRunId: text("profile_build_run_id").references(() => profileBuildRuns.id, { onDelete: "set null" }),
    targetRoleId: text("target_role_id").references(() => workspaceRoles.id, { onDelete: "set null" }),
    section: text("section").notNull(),
    claim: text("claim").notNull(),
    evidenceRefIds: jsonb("evidence_ref_ids").notNull().default(emptyArrayJson),
    scope: jsonb("scope").notNull().default(emptyObjectJson),
    validationStatus: text("validation_status").notNull(),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("observation_records_workspace_role_idx").on(table.workspaceId, table.targetRoleId, table.section)]
);

export const personEvidenceIndex = pgTable(
  "person_evidence_index",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    roleId: text("role_id").references(() => workspaceRoles.id, { onDelete: "cascade" }),
    evidenceRefId: text("evidence_ref_id").references(() => evidenceRefs.id, { onDelete: "cascade" }),
    observationRecordId: text("observation_record_id").references(() => observationRecords.id, { onDelete: "cascade" }),
    evidenceRole: text("evidence_role").notNull(),
    section: text("section"),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("person_evidence_index_role_idx").on(table.workspaceId, table.roleId, table.section)]
);

export const personaVersionCommits = pgTable(
  "persona_version_commits",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    commitNumber: integer("commit_number").notNull(),
    parentCommitId: text("parent_commit_id"),
    trigger: text("trigger").notNull(),
    sourceManifestHash: text("source_manifest_hash").notNull(),
    profileDocumentHash: text("profile_document_hash").notNull(),
    sourceManifest: jsonb("source_manifest").notNull().default(emptyObjectJson),
    profileChangeSummary: jsonb("profile_change_summary").notNull().default(emptyObjectJson),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("persona_commits_workspace_role_number_idx").on(table.workspaceId, table.targetRoleId, table.commitNumber),
    uniqueIndex("persona_commits_workspace_role_hash_idx").on(table.workspaceId, table.targetRoleId, table.profileDocumentHash),
    index("persona_commits_workspace_role_idx").on(table.workspaceId, table.targetRoleId, table.commitNumber)
  ]
);

export const personaDocuments = pgTable(
  "persona_documents",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    personaCommitId: text("persona_commit_id").notNull().references(() => personaVersionCommits.id, { onDelete: "cascade" }),
    documentVersion: text("document_version").notNull(),
    roleProfile: jsonb("role_profile").notNull(),
    dialogueStyleProfile: jsonb("dialogue_style_profile").notNull(),
    decisionActionProfile: jsonb("decision_action_profile").notNull(),
    relationshipMemories: jsonb("relationship_memories").notNull().default(emptyArrayJson),
    topicMemories: jsonb("topic_memories").notNull().default(emptyArrayJson),
    documentHash: text("document_hash").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("persona_documents_workspace_role_commit_idx").on(table.workspaceId, table.targetRoleId, table.personaCommitId),
    index("persona_documents_workspace_role_idx").on(table.workspaceId, table.targetRoleId, table.generatedAt)
  ]
);

export const personaHeads = pgTable(
  "persona_heads",
  {
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    activeCommitId: text("active_commit_id").references(() => personaVersionCommits.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.targetRoleId] })]
);

export const personaHeadMoveAudits = pgTable(
  "persona_head_move_audits",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    fromCommitId: text("from_commit_id").references(() => personaVersionCommits.id, { onDelete: "set null" }),
    toCommitId: text("to_commit_id").notNull().references(() => personaVersionCommits.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    requestedBy: text("requested_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("persona_head_audit_role_idx").on(table.workspaceId, table.targetRoleId, table.createdAt)]
);

export const personaProfileBlocks = pgTable(
  "persona_profile_blocks",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    personaCommitId: text("persona_commit_id").notNull().references(() => personaVersionCommits.id, { onDelete: "cascade" }),
    section: text("section").notNull(),
    counterpartRoleId: text("counterpart_role_id").references(() => workspaceRoles.id, { onDelete: "set null" }),
    // Generic memory key for section-scoped block rows (ADR-019 A3, COMMENT set by migration 0008):
    // topic_memory rows carry the normalized topic key today; reserved as the per-record key when
    // the E3 tool surface splits decision/topic blocks by retrieval unit.
    topicKey: text("topic_key"),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("persona_profile_blocks_lookup_idx").on(table.workspaceId, table.targetRoleId, table.personaCommitId, table.section)]
);

export const personaAgents = pgTable(
  "persona_agents",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    status: text("status").notNull(),
    settings: jsonb("settings").notNull().default(emptyObjectJson),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [uniqueIndex("persona_agents_workspace_role_idx").on(table.workspaceId, table.targetRoleId)]
);

export const personaChatSessions = pgTable(
  "persona_chat_sessions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    personaAgentId: text("persona_agent_id").notNull().references(() => personaAgents.id, { onDelete: "cascade" }),
    targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
    defaultCommitId: text("default_commit_id").references(() => personaVersionCommits.id, { onDelete: "set null" }),
    status: text("status").notNull(),
    title: text("title"),
    // E5: situational summary written ONLY by explicit import/沉淀 actions (ADR-003 A3).
    summary: text("summary"),
    // E6 pre-provisioned identity columns — E5 writes defaults only, zero business reads.
    interlocutorMode: text("interlocutor_mode").notNull().default("self"),
    counterpartRoleId: text("counterpart_role_id").references(() => workspaceRoles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("chat_sessions_workspace_idx").on(table.workspaceId, table.updatedAt)]
);

export const personaChatMessages = pgTable(
  "persona_chat_messages",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull().references(() => personaChatSessions.id, { onDelete: "cascade" }),
    sender: text("sender").notNull(),
    // 084: channel carries visibility (chat|trace); contentKind + payload carry the content union;
    // turnIndex gives deterministic same-transaction ordering.
    channel: text("channel").notNull().default("chat"),
    contentKind: text("content_kind").notNull().default("text"),
    text: text("text"),
    payload: jsonb("payload"),
    turnIndex: integer("turn_index").notNull().default(0),
    replyStatus: text("reply_status"),
    traceId: text("trace_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("chat_messages_session_idx").on(table.sessionId, table.createdAt),
    index("chat_messages_session_channel_idx").on(table.sessionId, table.channel, table.createdAt, table.turnIndex)
  ]
);

export const personaChatToolCalls = pgTable(
  "persona_chat_tool_calls",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull().references(() => personaChatSessions.id, { onDelete: "cascade" }),
    userMessageId: text("user_message_id").references(() => personaChatMessages.id, { onDelete: "set null" }),
    toolName: text("tool_name").notNull(),
    toolKind: text("tool_kind").notNull(),
    inputSummary: jsonb("input_summary").notNull().default(emptyObjectJson),
    outputSummary: jsonb("output_summary").notNull().default(emptyObjectJson),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("chat_tool_calls_session_idx").on(table.sessionId, table.createdAt)]
);

export const personaChatTraces = pgTable(
  "persona_chat_traces",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull().references(() => personaChatSessions.id, { onDelete: "cascade" }),
    userMessageId: text("user_message_id").notNull().references(() => personaChatMessages.id, { onDelete: "cascade" }),
    targetRoleIds: jsonb("target_role_ids").notNull(),
    usedPersonaCommitIds: jsonb("used_persona_commit_ids").notNull(),
    usedProfileBlockIds: jsonb("used_profile_block_ids").notNull(),
    toolCallTraceIds: jsonb("tool_call_trace_ids").notNull(),
    replyStatus: text("reply_status").notNull(),
    strategy: text("strategy"),
    fallbackReason: text("fallback_reason"),
    rounds: integer("rounds"),
    stopReason: text("stop_reason"),
    modelRef: text("model_ref"),
    promptVersion: text("prompt_version").notNull(),
    policyVersion: text("policy_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("chat_traces_session_idx").on(table.sessionId, table.createdAt)]
);

// 087-A provider model-call observability: one reference row per Persona Chat provider call (every
// langchain retrieval loop round plus the final reply). The large request/response blob lives in the
// ArtifactStore (MinIO/local); this table holds only "answerable without opening the object" metadata
// plus the artifact URI. Debug-only surface gated by PERSONA_PROVIDER_TRACE; not product truth and not
// migrated from the existing persona_chat_traces/tool_calls audit tables.
export const personaChatModelCallRefs = pgTable(
  "persona_chat_model_call_refs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull().references(() => personaChatSessions.id, { onDelete: "cascade" }),
    userMessageId: text("user_message_id").notNull().references(() => personaChatMessages.id, { onDelete: "cascade" }),
    callSeq: integer("call_seq").notNull(),
    callKind: text("call_kind").notNull(),
    modelRef: text("model_ref").notNull(),
    status: text("status").notNull(),
    httpStatus: integer("http_status"),
    latencyMs: integer("latency_ms").notNull(),
    tokenUsage: jsonb("token_usage"),
    promptTemplateId: text("prompt_template_id"),
    policyVersion: text("policy_version"),
    reasoningEffort: text("reasoning_effort"),
    thinkingType: text("thinking_type"),
    artifactUri: text("artifact_uri"),
    payloadSha256: text("payload_sha256"),
    payloadBytes: integer("payload_bytes"),
    truncated: boolean("truncated").notNull().default(false),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("persona_chat_model_call_refs_scope_idx").on(table.workspaceId, table.sessionId, table.userMessageId, table.callSeq)
  ]
);

// ADR-022 workspace-wide model-call write truth. This is intentionally independent from the legacy
// Chat-only reference table above and stores only server-redacted metadata/availability plus a record hash.
export const workspaceModelCallEvents = pgTable(
  "workspace_model_call_events",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    origin: jsonb("origin").notNull().default(emptyObjectJson),
    attempt: integer("attempt").notNull(),
    provider: text("provider").notNull(),
    modelRef: text("model_ref").notNull(),
    endpointPath: text("endpoint_path").notNull(),
    providerSurfaceId: text("provider_surface_id").notNull(),
    promptTemplateId: text("prompt_template_id").notNull(),
    promptVersion: text("prompt_version").notNull(),
    contentHash: text("content_hash").notNull(),
    experimentArm: text("experiment_arm").notNull(),
    promptContractId: text("prompt_contract_id").notNull(),
    supplyLayoutId: text("supply_layout_id").notNull(),
    responseSchemaId: text("response_schema_id").notNull(),
    policyVersion: text("policy_version").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    status: text("status").notNull(),
    httpStatus: integer("http_status"),
    providerStatus: text("provider_status"),
    providerResponseId: text("provider_response_id"),
    tokenUsage: jsonb("token_usage"),
    parameters: jsonb("parameters").notNull().default(emptyObjectJson),
    captureState: text("capture_state").notNull(),
    captureFailure: jsonb("capture_failure"),
    captureSha256: text("capture_sha256").notNull(),
    error: jsonb("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("workspace_model_call_events_timeline_idx").on(table.workspaceId, table.startedAt, table.id),
    index("workspace_model_call_events_detail_idx").on(table.workspaceId, table.id),
    index("workspace_model_call_events_retention_idx").on(table.workspaceId, table.startedAt)
  ]
);

// Full redacted logical record and durable recovery-copy work state. The DB body remains projector truth
// even when MinIO is temporarily unavailable; it is never a legacy artifact reference.
export const workspaceModelCallCaptureOutbox = pgTable(
  "workspace_model_call_capture_outbox",
  {
    modelCallId: text("model_call_id").primaryKey().references(() => workspaceModelCallEvents.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    logicalRecord: jsonb("logical_record").notNull(),
    logicalRecordSha256: text("logical_record_sha256").notNull(),
    logicalRecordBytes: integer("logical_record_bytes").notNull(),
    recoveryCopyState: text("recovery_copy_state").notNull().default("pending"),
    recoveryCopySha256: text("recovery_copy_sha256"),
    recoveryCopyKey: text("recovery_copy_key"),
    attemptCount: integer("attempt_count").notNull().default(0),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastErrorRedacted: text("last_error_redacted"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("workspace_model_call_capture_outbox_claim_idx").on(table.recoveryCopyState, table.nextAttemptAt, table.createdAt),
    index("workspace_model_call_capture_outbox_workspace_idx").on(table.workspaceId, table.createdAt)
  ]
);

// Coalesced projection intent. `desiredEpoch` advances in the same transaction as each capture/state
// change; a worker may project many advances in one serialized generation.
export const workspaceModelCallProjectionJobs = pgTable("workspace_model_call_projection_jobs", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  desiredEpoch: integer("desired_epoch").notNull().default(0),
  // Fixed at every desired-epoch advance so retries materialize the exact same retention set/body.
  desiredEpochSnapshotAt: timestamp("desired_epoch_snapshot_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("pending"),
  attemptCount: integer("attempt_count").notNull().default(0),
  leaseOwner: text("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  lastErrorCode: text("last_error_code"),
  lastErrorRedacted: text("last_error_redacted"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

// Last fully-published canonical snapshot state. This is the typed availability source when a current
// DB metadata row has not yet reached `events.json` or a terminal capacity/collision fault occurs.
export const workspaceModelCallProjectionStates = pgTable("workspace_model_call_projection_states", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  projectedEpoch: integer("projected_epoch").notNull().default(0),
  generation: integer("generation").notNull().default(0),
  canonicalSha256: text("canonical_sha256"),
  canonicalBytes: integer("canonical_bytes"),
  availabilityState: text("availability_state").notNull().default("pending"),
  availabilityDetail: jsonb("availability_detail").notNull().default(emptyObjectJson),
  lastProjectedAt: timestamp("last_projected_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

// Body-free evidence that a workspace's older Trace period expired; it lets a later API/UI distinguish an
// empty timeline from retention removal without keeping event ids, prompts, outputs, or credentials.
export const workspaceModelCallRetentionAccumulators = pgTable("workspace_model_call_retention_accumulators", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  expiredCount: integer("expired_count").notNull().default(0),
  oldestExpiredStartedAt: timestamp("oldest_expired_started_at", { withTimezone: true }),
  newestExpiredStartedAt: timestamp("newest_expired_started_at", { withTimezone: true }),
  reason: text("reason").notNull().default("retention_expired"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const workflowToolCalls = pgTable(
  "workflow_tool_calls",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    profileBuildRunId: text("profile_build_run_id").references(() => profileBuildRuns.id, { onDelete: "cascade" }),
    toolName: text("tool_name").notNull(),
    toolKind: text("tool_kind").notNull(),
    inputSummary: jsonb("input_summary").notNull().default(emptyObjectJson),
    outputSummary: jsonb("output_summary").notNull().default(emptyObjectJson),
    status: text("status").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("workflow_tool_calls_idempotency_idx").on(table.workspaceId, table.idempotencyKey),
    index("workflow_tool_calls_run_idx").on(table.profileBuildRunId, table.createdAt)
  ]
);

export const traceIssues = pgTable(
  "trace_issues",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    traceScope: text("trace_scope").notNull(),
    scopeId: text("scope_id").notNull(),
    severity: text("severity").notNull(),
    issueCode: text("issue_code").notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("trace_issues_workspace_idx").on(table.workspaceId, table.createdAt)]
);

export const queueOutbox = pgTable(
  "queue_outbox",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    queueName: text("queue_name").notNull(),
    jobName: text("job_name").notNull(),
    jobId: text("job_id").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastErrorRedacted: text("last_error_redacted"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("queue_outbox_job_id_idx").on(table.jobId),
    index("queue_outbox_status_idx").on(table.status, table.nextAttemptAt),
    index("queue_outbox_workspace_idx").on(table.workspaceId)
  ]
);

export const workerRuns = pgTable(
  "worker_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    queueName: text("queue_name").notNull(),
    jobId: text("job_id").notNull(),
    workerName: text("worker_name").notNull(),
    status: text("status").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    redactedError: text("redacted_error"),
    metrics: jsonb("metrics").notNull().default(emptyObjectJson)
  },
  (table) => [
    uniqueIndex("worker_runs_job_attempt_idx").on(table.jobId, table.attemptNumber),
    index("worker_runs_workspace_idx").on(table.workspaceId, table.startedAt)
  ]
);

// Task 086 DB-only worker liveness: one row per worker instance ({hostname}:{pid}), upserted after a
// successful Redis ping; the API POST /profile-builds health gate reads its freshness. Not product truth.
export const workerHeartbeats = pgTable("worker_heartbeats", {
  id: text("id").primaryKey(),
  workerName: text("worker_name").notNull(),
  queues: jsonb("queues").notNull().default(emptyArrayJson),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const proactiveMessageProposals = pgTable("proactive_message_proposals", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  personaAgentId: text("persona_agent_id").notNull().references(() => personaAgents.id, { onDelete: "cascade" }),
  targetRoleId: text("target_role_id").notNull().references(() => workspaceRoles.id, { onDelete: "cascade" }),
  triggerKind: text("trigger_kind").notNull(),
  proposalText: text("proposal_text").notNull(),
  rationaleSummary: text("rationale_summary").notNull(),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const proactiveMessageOutbox = pgTable("proactive_message_outbox", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  proposalId: text("proposal_id").notNull().references(() => proactiveMessageProposals.id, { onDelete: "cascade" }),
  deliveryStatus: text("delivery_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const schemaTableNames = [
  "users",
  "sessions",
  "workspaces",
  "workspace_roles",
  "source_documents",
  "source_speakers",
  "speaker_role_bindings",
  "source_speaker_binding_drafts",
  "canonical_conversation_messages",
  "import_quality_reports",
  "profile_build_runs",
  "profile_build_steps",
  "provider_traces",
  "evidence_refs",
  "observation_records",
  "person_evidence_index",
  "persona_version_commits",
  "persona_documents",
  "persona_heads",
  "persona_head_move_audits",
  "persona_profile_blocks",
  "persona_agents",
  "persona_chat_sessions",
  "persona_chat_messages",
  "persona_chat_tool_calls",
  "persona_chat_traces",
  "persona_chat_model_call_refs",
  "workspace_model_call_events",
  "workspace_model_call_capture_outbox",
  "workspace_model_call_projection_jobs",
  "workspace_model_call_projection_states",
  "workspace_model_call_retention_accumulators",
  "workflow_tool_calls",
  "trace_issues",
  "queue_outbox",
  "worker_runs",
  "worker_heartbeats",
  "proactive_message_proposals",
  "proactive_message_outbox"
] as const;
