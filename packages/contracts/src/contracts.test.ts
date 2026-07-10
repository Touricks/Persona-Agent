// Contract package tests for PersonaMemory v10 DTO parser authority and ownership gates.
import { expect, test } from "vitest";
import {
  agentChatTranscriptImportRequestSchema,
  agentChatTranscriptImportResultSchema,
  agentChatTranscriptSourceSchema,
  backendOwnedDtoContracts,
  bulkDeleteWorkspacesRequestSchema,
  bulkDeleteWorkspacesResponseSchema,
  candidateObservationSchema,
  canonicalConversationMessageSchema,
  confirmSpeakerBindingRequestSchema,
  saveSpeakerBindingDraftRequestSchema,
  speakerBindingDraftSchema,
  confirmSpeakerBindingResponseSchema,
  conversationSourceImportRequestSchema,
  conversationSourceImportResponseSchema,
  createWorkspaceRoleRequestSchema,
  createWorkspaceRequestSchema,
  createWorkspaceResponseSchema,
  deleteWorkspaceResponseSchema,
  headMovementAuditSchema,
  importQualityReportSchema,
  getHistoryMessagesInputSchema,
  listHistorySessionsInputSchema,
  getRoleProfileBlockInputSchema,
  listWorkspacesResponseSchema,
  listWorkspaceRolesToolInputSchema,
  llmFacingDtoContracts,
  maxBulkDeleteWorkspaceCount,
  personaChatFinalOutputSchema,
  personaChatMessageSchema,
  personaChatMessageListResponseSchema,
  personaChatOutboxSummarySchema,
  personaChatResponseStatusSchema,
  personaChatSessionSchema,
  personaChatSessionDetailResponseSchema,
  personaChatSessionListResponseSchema,
  personaChatToolCallSchema,
  personaChatTraceSchema,
  personaReplySignalsSchema,
  personaDocumentSchema,
  personaHeadSchema,
  profilePreviewResponseSchema,
  personaVersionCommitSchema,
  profileBlockSchema,
  profileBuildDomainMetadataMap,
  profileBuildExplainabilityStepNames,
  profileBuildRunConflictErrorCode,
  profileBuildRunLeaseExpiredErrorCode,
  profileBuildRunSchema,
  profileBuildRunStatusSchema,
  profileBuildScopeSchema,
  profileBuildSectionStatusMapSchema,
  profileBuildSectionStepName,
  profileBuildSectionStepNames,
  profileBuildStepSchema,
  profileBuildStepMetadataMap,
  profileBuildWorkerUnavailableErrorCode,
  profileExtractionSignalSetSchema,
  profileSectionVerifyDryrunInputSchema,
  profileSectionVerifyDryrunResultSchema,
  profileSectionExtractionEmitSchema,
  profileReadToolOutputSchema,
  profileMergeModelOutputSchema,
  profileMergePatchSchema,
  profilePatchSignalSchema,
  providerTraceSchema,
  queueTaskSchema,
  replyStatusDecisionSchema,
  restorePersonaHeadRequestSchema,
  restorePersonaHeadResultSchema,
  retentionCleanupResultSchema,
  savePersonaVersionRequestSchema,
  savePersonaVersionResultSchema,
  searchDecisionMemoryInputSchema,
  searchRelationshipMemoryInputSchema,
  searchTopicMemoryInputSchema,
  sendPersonaChatMessageRequestSchema,
  sendPersonaChatMessageResponseSchema,
  sourceDocumentSchema,
  sourceBindingSummaryListResponseSchema,
  sourceBindingSummarySchema,
  sourceSpeakerListResponseSchema,
  sourceSpeakerSchema,
  speakerRoleBindingSchema,
  startPersonaChatSessionRequestSchema,
  startPersonaChatSessionResponseSchema,
  startProfileBuildRequestSchema,
  startProfileBuildResponseSchema,
  traceConsoleChatDetailResponseSchema,
  traceConsoleProfileBuildExplainabilityResponseSchema,
  traceConsoleProfileBuildStepViewSchema,
  traceConsoleOverviewResponseSchema,
  traceConsoleProfileBuildDetailResponseSchema,
  traceIssueSchema,
  updateWorkspaceRequestSchema,
  updateWorkspaceRoleRequestSchema,
  workflowToolCallSchema,
  assessPersonaReplyStatusInputSchema,
  personaReplyGenerateInputSchema,
  workspaceDisplayNameMaxLength,
  workspaceRecordSchema,
  workspaceResponseSchema,
  workspaceHomeSummaryResponseSchema,
  workspaceSchema,
  workspaceSummarySchema,
  workspaceRoleListResponseSchema,
  workspaceRoleResponseSchema,
  workspaceRoleSchema
} from "./index";

const now = "2026-06-30T00:00:00.000Z";
const allowedFieldOwners = new Set([
  "model",
  "tool",
  "orchestrator",
  "validator",
  "merger",
  "db",
  "user_action",
  "policy"
]);

// Verifies representative valid DTOs parse through the exported Zod schemas.
function expectCanonicalDtoSchemasToParse(): void {
  expect(createWorkspaceRequestSchema.parse({ displayName: "Research space" })).toMatchObject({
    displayName: "Research space"
  });

  const workspaceRecord = workspaceRecordSchema.parse({
    id: "workspace_1",
    displayName: "Research workspace",
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now
  });
  expect(createWorkspaceResponseSchema.parse({ workspace: workspaceRecord })).toMatchObject({
    workspace: { id: "workspace_1" }
  });
  expect(workspaceSchema.parse(workspaceRecord)).toMatchObject({ lastActivityAt: now });
  expect(
    workspaceSummarySchema.parse({
      ...workspaceRecord,
      counts: {
        sourceDocumentCount: 0,
        workspaceRoleCount: 0,
        targetRoleCount: 0,
        profileBuildRunCount: 0,
        chatSessionCount: 0
      },
      activeProfile: {
        commitNumber: 2,
        targetRoleDisplayName: "Alex Rivera",
        activeHeadCount: 1
      }
    })
  ).toMatchObject({ activeProfile: { commitNumber: 2 }, counts: { sourceDocumentCount: 0 } });
  expect(listWorkspacesResponseSchema.parse({ workspaces: [workspaceRecord] })).toMatchObject({
    workspaces: [{ id: "workspace_1" }]
  });
  expect(
    workspaceHomeSummaryResponseSchema.parse({
      summary: {
        workspace: workspaceRecord,
        counts: {
          sourceDocumentCount: 1,
          pendingSourceDocumentCount: 1,
          targetRoleCount: 1,
          contextRoleCount: 1,
          profileBuildRunCount: 1,
          activePersonaHeadCount: 1,
          chatSessionCount: 1,
          providerTraceCount: 1,
          chatTraceCount: 1,
          traceIssueCount: 1
        },
        modules: [
          { key: "import", status: "ready", primaryCount: 1, attentionCount: 1, updatedAt: now },
          { key: "roles", status: "ready", primaryCount: 2, attentionCount: 0, updatedAt: now },
          { key: "profileBuild", status: "ready", primaryCount: 1, attentionCount: 0, updatedAt: now },
          { key: "profilePreview", status: "ready", primaryCount: 1, attentionCount: 0, updatedAt: now },
          { key: "chat", status: "ready", primaryCount: 1, attentionCount: 0, updatedAt: now },
          { key: "trace", status: "ready", primaryCount: 3, attentionCount: 1, updatedAt: now }
        ],
        nextActions: [
          {
            key: "roles",
            code: "bind_source_speakers"
          }
        ],
        activity: [
          {
            key: "import",
            occurredAt: now,
            count: 1
          }
        ]
      }
    })
  ).toMatchObject({
    summary: {
      counts: { sourceDocumentCount: 1 },
      modules: expect.arrayContaining([expect.objectContaining({ key: "import" })])
    }
  });
  expect(updateWorkspaceRequestSchema.parse({ displayName: "Updated space" })).toMatchObject({
    displayName: "Updated space"
  });
  expect(deleteWorkspaceResponseSchema.parse({ workspaceId: "workspace_1", deletedAt: now })).toMatchObject({
    workspaceId: "workspace_1"
  });
  expect(bulkDeleteWorkspacesRequestSchema.parse({ workspaceIds: ["workspace_1", "workspace_2"] })).toEqual({
    workspaceIds: ["workspace_1", "workspace_2"]
  });
  expect(
    bulkDeleteWorkspacesResponseSchema.parse({
      deletedWorkspaceIds: ["workspace_1", "workspace_2"],
      deletedAt: now
    })
  ).toMatchObject({ deletedWorkspaceIds: ["workspace_1", "workspace_2"] });

  expect(
    conversationSourceImportRequestSchema.parse({
      sourceKind: "uploaded_conversation",
      sourceFormat: "feishu_text",
      filename: "feishu.txt",
      rawText: "speaker 00:01\nhello",
      retentionPolicy: "discard_after_successful_merge"
    })
  ).toMatchObject({ sourceFormat: "feishu_text" });

  const sourceDocument = sourceDocumentSchema.parse({
    id: "src_1",
    workspaceId: "workspace_1",
    sourceKind: "uploaded_conversation",
    filename: "feishu.txt",
    rawTextHash: "sha256:raw",
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    createdAt: now
  });

  expect(
    sourceDocument
  ).toMatchObject({ id: "src_1" });

  expect(
    sourceSpeakerSchema.parse({
      id: "speaker_1",
      workspaceId: "workspace_1",
      sourceDocumentId: "src_1",
      sourceSpeakerLabel: "Alice",
      sampleText: "hello",
      messageCount: 3,
      createdAt: now
    })
  ).toMatchObject({ sourceSpeakerLabel: "Alice" });

  const importQuality = importQualityReportSchema.parse({
    id: "quality_1",
    workspaceId: "workspace_1",
    sourceDocumentId: "src_1",
    report: {
      format: "feishu_text",
      status: "parsed",
      messageCount: 1,
      speakerCount: 1,
      warnings: []
    },
    createdAt: now
  });

  expect(
    canonicalConversationMessageSchema.parse({
      id: "message_1",
      workspaceId: "workspace_1",
      sourceDocumentId: "src_1",
      sourceMessageId: "source-msg-000001",
      orderIndex: 0,
      timestamp: now,
      sourceSpeakerLabel: "Alice",
      text: "hello",
      replyTo: [],
      sourceSpan: { lineNumber: 1 },
      parserQuality: "exact",
      messageType: "human_message",
      createdAt: now
    })
  ).toMatchObject({ sourceMessageId: "source-msg-000001" });

  expect(
    conversationSourceImportResponseSchema.parse({
      sourceDocument,
      speakerCount: 1,
      canonicalMessageCount: 1,
      storageUri: "artifact://local/workspaces/workspace_1/sources/src_1/feishu.txt",
      importQuality
    })
  ).toMatchObject({ canonicalMessageCount: 1 });

  expect(
    sourceBindingSummarySchema.parse({
      sourceDocumentId: "src_1",
      filename: "feishu.txt",
      parseStatus: "parsed",
      lifecycleStatus: "staged",
      bindingStatus: "pending",
      canDelete: true,
      speakerCount: 1,
      confirmedBindingCount: 0,
      canonicalMessageCount: 1,
      createdAt: now
    })
  ).toMatchObject({ sourceDocumentId: "src_1", bindingStatus: "pending", canDelete: true });
  expect(
    sourceBindingSummaryListResponseSchema.parse({
      sources: [
        {
          sourceDocumentId: "src_1",
          filename: "feishu.txt",
          parseStatus: "parsed",
          lifecycleStatus: "staged",
          bindingStatus: "pending",
          canDelete: true,
          speakerCount: 1,
          confirmedBindingCount: 0,
          canonicalMessageCount: 1,
          createdAt: now
        }
      ]
    })
  ).toMatchObject({ sources: [{ sourceDocumentId: "src_1" }] });

  expect(
    workspaceRoleSchema.parse({
      id: "role_1",
      workspaceId: "workspace_1",
      displayName: "Alice",
      note: "Target role note",
      aliases: ["A"],
      profileClass: "target",
      createdAt: now,
      updatedAt: now
    })
  ).toMatchObject({ profileClass: "target" });

  expect(
    createWorkspaceRoleRequestSchema.parse({
      displayName: "Alice",
      note: "Target role note",
      profileClass: "target"
    })
  ).toMatchObject({ profileClass: "target" });

  expect(
    updateWorkspaceRoleRequestSchema.parse({
      displayName: "Alice M.",
      note: "Updated note"
    })
  ).toMatchObject({ displayName: "Alice M.", note: "Updated note" });

  const workspaceRole = workspaceRoleSchema.parse({
    id: "role_1",
    workspaceId: "workspace_1",
    displayName: "Alice",
    note: "Target role note",
    aliases: ["A"],
    profileClass: "target",
    createdAt: now,
    updatedAt: now
  });

  expect(workspaceRoleResponseSchema.parse({ role: workspaceRole })).toMatchObject({
    role: { id: "role_1" }
  });
  expect(workspaceRoleListResponseSchema.parse({ roles: [workspaceRole] })).toMatchObject({
    roles: [{ profileClass: "target" }]
  });

  expect(
    speakerRoleBindingSchema.parse({
      id: "binding_1",
      workspaceId: "workspace_1",
      sourceDocumentId: "src_1",
      sourceSpeakerId: "speaker_1",
      workspaceRoleId: "role_1",
      action: "bind_existing_target",
      status: "confirmed",
      confirmedByUser: true,
      updatedAt: now
    })
  ).toMatchObject({ action: "bind_existing_target" });

  const speakerBinding = speakerRoleBindingSchema.parse({
    id: "binding_1",
    workspaceId: "workspace_1",
    sourceDocumentId: "src_1",
    sourceSpeakerId: "speaker_1",
    workspaceRoleId: "role_1",
    action: "bind_existing_target",
    status: "confirmed",
    confirmedByUser: true,
    updatedAt: now
  });

  expect(confirmSpeakerBindingRequestSchema.parse({})).toEqual({});
  expect(() => confirmSpeakerBindingRequestSchema.parse({ decisions: [] })).toThrow();

  expect(
    saveSpeakerBindingDraftRequestSchema.parse({
      decision: "create_new_target",
      displayName: "Alice",
      note: "Created from source speaker"
    })
  ).toMatchObject({ decision: "create_new_target", displayName: "Alice" });
  expect(
    saveSpeakerBindingDraftRequestSchema.parse({ decision: "bind_draft_person", originSourceSpeakerId: "speaker_1" })
  ).toMatchObject({ decision: "bind_draft_person" });
  expect(() => saveSpeakerBindingDraftRequestSchema.parse({ decision: "bind_draft_person" })).toThrow();

  const bindingDraft = speakerBindingDraftSchema.parse({
    id: "draft_1",
    workspaceId: "workspace_1",
    sourceDocumentId: "src_1",
    sourceSpeakerId: "speaker_1",
    decision: "create_new_target",
    displayName: "Alice",
    note: "",
    updatedAt: now
  });

  expect(
    confirmSpeakerBindingResponseSchema.parse({
      bindings: [speakerBinding],
      workspaceRoles: [workspaceRole]
    })
  ).toMatchObject({ bindings: [{ status: "confirmed" }] });

  expect(
    sourceSpeakerListResponseSchema.parse({
      sourceSpeakers: [
        {
          id: "speaker_1",
          workspaceId: "workspace_1",
          sourceDocumentId: "src_1",
          sourceSpeakerLabel: "Alice",
          sampleText: "hello",
          messageCount: 3,
          createdAt: now
        }
      ],
      bindings: [speakerBinding],
      bindingDrafts: [bindingDraft]
    })
  ).toMatchObject({ sourceSpeakers: [{ sourceSpeakerLabel: "Alice" }], bindingDrafts: [{ decision: "create_new_target" }] });

  expect(
    profileBuildScopeSchema.parse({
      workspaceId: "workspace_1",
      sourceDocumentIds: ["src_1"],
      targetRoleIds: ["role_1"],
      contextRoleIds: ["role_2"],
      otherRoleIds: [],
      policyVersion: "policy.v1"
    })
  ).toMatchObject({ targetRoleIds: ["role_1"] });

  expect(
    startProfileBuildRequestSchema.parse({
      sourceDocumentIds: ["src_1"],
      targetRoleIds: ["role_1"],
      contextRoleIds: ["role_2"],
      otherRoleIds: ["role_3"],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      modelRef: "model.v1"
    })
  ).toMatchObject({ promptVersion: "prompt.v1" });

  const profileBuildRun = profileBuildRunSchema.parse({
    id: "run_1",
    workspaceId: "workspace_1",
    sourceDocumentIds: ["src_1"],
    targetRoleIds: ["role_1"],
    contextRoleIds: ["role_2"],
    otherRoleIds: ["role_3"],
    status: "queued",
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1",
    modelRef: "model.v1",
    resultSummary: {},
    warnings: [],
    createdAt: now,
    updatedAt: now
  });
  const profileBuildStep = profileBuildStepSchema.parse({
    id: "step_1",
    workspaceId: "workspace_1",
    profileBuildRunId: "run_1",
    stepName: "prepare_build",
    status: "queued",
    inputRef: { sourceDocumentIds: ["src_1"] },
    outputSummary: {},
    createdAt: now
  });

  expect(
    workflowToolCallSchema.parse({
      id: "tool_1",
      workspaceId: "workspace_1",
      profileBuildRunId: "run_1",
      toolName: "start_profile_build",
      toolKind: "trace",
      inputSummary: { profileBuildRunId: "run_1" },
      outputSummary: {},
      status: "queued",
      idempotencyKey: "profile-build:run_1:start",
      createdAt: now
    })
  ).toMatchObject({ toolKind: "trace" });

  expect(
    startProfileBuildResponseSchema.parse({
      run: profileBuildRun,
      steps: [profileBuildStep],
      outbox: {
        id: "outbox_1",
        queueName: "profile-build",
        jobName: "start_profile_build",
        jobId: "pm_profile_build_hash"
      }
    })
  ).toMatchObject({ run: { status: "queued" } });

  expect(profileBuildExplainabilityStepNames).toEqual([
    "prepare_build",
    "extract_profile_patch",
    "extract_profile_patch:role_profile",
    "extract_profile_patch:dialogue_style",
    "extract_profile_patch:decision_action",
    "extract_profile_patch:relationship_memory",
    "extract_profile_patch:topic_memory",
    "verify_candidate_signals",
    "merge_profile_patch",
    "save_persona_version",
    "retention_cleanup",
    "write_trace"
  ]);
  expect(profileBuildSectionStepNames).toEqual([
    "extract_profile_patch:role_profile",
    "extract_profile_patch:dialogue_style",
    "extract_profile_patch:decision_action",
    "extract_profile_patch:relationship_memory",
    "extract_profile_patch:topic_memory"
  ]);
  expect(profileBuildSectionStepName("role_profile")).toBe("extract_profile_patch:role_profile");
  expect(profileBuildSectionStepName("topic_memory")).toBe("extract_profile_patch:topic_memory");
  expect(profileBuildStepMetadataMap.prepare_build.label).toBe("Prepare build");
  expect(profileBuildStepMetadataMap.extract_profile_patch.label).toBe("Extract five-domain profile candidates");
  expect(profileBuildStepMetadataMap["extract_profile_patch:role_profile"].label).toBe("Extract Role & Identity candidates");
  expect(profileBuildStepMetadataMap["extract_profile_patch:relationship_memory"].description).toContain("per counterpart");
  expect(profileBuildStepMetadataMap.write_trace.label).toBe("Finalize build trace");
  expect(profileBuildRunConflictErrorCode).toBe("PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT");
  expect(profileBuildWorkerUnavailableErrorCode).toBe("WORKER_UNAVAILABLE");
  expect(profileBuildRunLeaseExpiredErrorCode).toBe("RUN_LEASE_EXPIRED");
  expect(profileBuildRunStatusSchema.parse("completed_partial")).toBe("completed_partial");
  expect(profileBuildSectionStatusMapSchema.parse({ role_profile: "extracted", dialogue_style: "failed_provider" })).toMatchObject({
    role_profile: "extracted"
  });
  expect(profileBuildSectionStatusMapSchema.safeParse({ role_profile: "not_a_status" }).success).toBe(false);
  expect(profileBuildDomainMetadataMap.role_profile.label).toBe("Role & Identity");
  expect(profileBuildDomainMetadataMap.dialogue_style.label).toBe("Dialogue Style");
  expect(profileBuildDomainMetadataMap.decision_action.label).toBe("Decision / Action");
  expect(profileBuildDomainMetadataMap.relationship_memory.label).toBe("Relationships");
  expect(profileBuildDomainMetadataMap.topic_memory.label).toBe("Topics");
  const profileBuildExplainabilityResponse = traceConsoleProfileBuildExplainabilityResponseSchema.parse({
    run: profileBuildRun,
    steps: [profileBuildStep],
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: {
      workspaceId: "workspace_1",
      profileBuildRunId: "run_1",
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: [],
    stepViews: [
      {
        stepName: "prepare_build",
        label: "Prepare build",
        description: "Validate build scope.",
        status: "succeeded",
        hasPersistedRow: true,
        outputSummary: { prepared: true },
        finishedAt: now
      },
      {
        stepName: "extract_profile_patch",
        label: "Extract five-domain profile candidates",
        description: "Run extraction.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {},
        children: [
          {
            stepName: "extract_profile_patch:role_profile",
            label: "Extract Role & Identity candidates",
            description: "Run role extraction.",
            status: "not_started",
            hasPersistedRow: false,
            outputSummary: {}
          },
          {
            stepName: "extract_profile_patch:dialogue_style",
            label: "Extract Dialogue Style candidates",
            description: "Run dialogue extraction.",
            status: "not_started",
            hasPersistedRow: false,
            outputSummary: {}
          },
          {
            stepName: "extract_profile_patch:decision_action",
            label: "Extract Decision / Action candidates",
            description: "Run decision extraction.",
            status: "not_started",
            hasPersistedRow: false,
            outputSummary: {}
          },
          {
            stepName: "extract_profile_patch:relationship_memory",
            label: "Extract Relationship Memory candidates",
            description: "Run relationship extraction.",
            status: "not_started",
            hasPersistedRow: false,
            outputSummary: {}
          },
          {
            stepName: "extract_profile_patch:topic_memory",
            label: "Extract Topic Memory candidates",
            description: "Run topic extraction.",
            status: "not_started",
            hasPersistedRow: false,
            outputSummary: {}
          }
        ]
      }
    ],
    domainProgress: [
      {
        section: "role_profile",
        label: "Role & Identity",
        status: "not_started",
        candidateCount: 0,
        verifiedCount: 0,
        rejectedCount: 0
      }
    ]
  });
  expect(profileBuildExplainabilityResponse.stepViews).toContainEqual(expect.objectContaining({ label: "Prepare build" }));
  expect(profileBuildExplainabilityResponse.domainProgress).toContainEqual(expect.objectContaining({ label: "Role & Identity" }));
  // The five per-section extraction steps nest under the rollup; the top level never flattens them.
  const explainabilityExtractStep = profileBuildExplainabilityResponse.stepViews.find((step) => step.stepName === "extract_profile_patch");
  expect(explainabilityExtractStep?.children).toHaveLength(5);
  expect(profileBuildExplainabilityResponse.stepViews.every((step) => !step.stepName.includes(":"))).toBe(true);
  // Nesting is one level deep only: a child (base) node rejects its own children under strict parsing.
  expect(
    traceConsoleProfileBuildStepViewSchema.safeParse({
      stepName: "extract_profile_patch:role_profile",
      label: "Extract Role & Identity candidates",
      description: "Run role extraction.",
      status: "not_started",
      hasPersistedRow: false,
      outputSummary: {},
      children: [
        {
          stepName: "extract_profile_patch:role_profile",
          label: "Nested",
          description: "Nested",
          status: "not_started",
          hasPersistedRow: false,
          outputSummary: {},
          children: []
        }
      ]
    }).success
  ).toBe(false);

  expect(
    candidateObservationSchema.parse({
      claim: "Alice gives concise answers.",
      evidencePointers: [{ messageId: "message_1", quote: "短一点就好", role: "support" }],
      scopeHint: { topicLabel: "communication" }
    })
  ).toMatchObject({ claim: "Alice gives concise answers." });

  expect(
    profilePatchSignalSchema.parse({
      targetRoleHint: "Alice",
      section: "dialogue_style",
      observations: [
        {
          claim: "Alice prefers concise replies.",
          evidencePointers: [{ messageId: "message_1", quote: "短一点就好" }]
        }
      ],
      warnings: ["single-source candidate"]
    })
  ).toMatchObject({ section: "dialogue_style" });

  expect(
    profileExtractionSignalSetSchema.parse({
      signals: [
        {
          targetRoleHint: "Alice",
          section: "dialogue_style",
          observations: [
            {
              claim: "Alice prefers concise replies.",
              evidencePointers: [{ messageId: "message_1", quote: "短一点就好" }]
            }
          ]
        }
      ],
      warnings: ["candidate only"]
    })
  ).toMatchObject({ signals: [{ targetRoleHint: "Alice" }] });

  const emitSignal = {
    targetRoleHint: "Alice",
    observations: [
      {
        claim: "Alice prefers concise replies.",
        evidencePointers: [{ messageId: "src1:message_1", quote: "短一点就好" }]
      }
    ]
  };
  expect(profileSectionExtractionEmitSchema.parse({ signals: [emitSignal] })).toMatchObject({
    signals: [{ targetRoleHint: "Alice", observations: [{ claim: "Alice prefers concise replies." }] }]
  });
  expect(
    profileSectionExtractionEmitSchema.parse({ noEvidence: true, noEvidenceReason: "No messages in this domain mention topic preferences." })
  ).toMatchObject({ noEvidence: true });
  // Reverse: signals and noEvidence together violate the XOR invariant.
  expect(profileSectionExtractionEmitSchema.safeParse({ signals: [emitSignal], noEvidence: true, noEvidenceReason: "x" }).success).toBe(false);
  // Reverse: noEvidence without a reason is rejected (no-evidence must be a logged decision).
  expect(profileSectionExtractionEmitSchema.safeParse({ noEvidence: true }).success).toBe(false);
  // Reverse: neither signals nor noEvidence provided.
  expect(profileSectionExtractionEmitSchema.safeParse({ warnings: ["orphan warning"] }).success).toBe(false);
  // Reverse: empty signals array is not a valid "has signals" emit.
  expect(profileSectionExtractionEmitSchema.safeParse({ signals: [] }).success).toBe(false);
  // Reverse: a signal without a targetRoleHint cannot be attributed by verification.
  expect(profileSectionExtractionEmitSchema.safeParse({ signals: [{ observations: emitSignal.observations }] }).success).toBe(false);
  // Reverse: the model may not self-report the loop-pinned section through the contract.
  expect(profileSectionExtractionEmitSchema.safeParse({ section: "dialogue_style", signals: [emitSignal] }).success).toBe(false);
  // Reverse: warnings above the bound are rejected.
  expect(
    profileSectionExtractionEmitSchema.safeParse({
      signals: [emitSignal],
      warnings: Array.from({ length: 11 }, (_, index) => `warning_${index}`)
    }).success
  ).toBe(false);

  const dryrunCandidate = {
    targetRoleHint: "Alice",
    claim: "Alice prefers concise replies.",
    evidencePointers: [{ messageId: "src1:message_1", quote: "短一点就好" }]
  };
  expect(profileSectionVerifyDryrunInputSchema.parse({ candidates: [] })).toMatchObject({ candidates: [] });
  expect(profileSectionVerifyDryrunInputSchema.parse({ candidates: [dryrunCandidate] })).toMatchObject({
    candidates: [{ targetRoleHint: "Alice" }]
  });
  expect(profileSectionVerifyDryrunInputSchema.safeParse({ candidates: Array.from({ length: 31 }, () => dryrunCandidate) }).success).toBe(false);
  // Reverse: dry-run candidates without a targetRoleHint are rejected.
  expect(profileSectionVerifyDryrunInputSchema.safeParse({ candidates: [{ claim: "x", evidencePointers: dryrunCandidate.evidencePointers }] }).success).toBe(false);
  expect(
    profileSectionVerifyDryrunResultSchema.parse({
      results: [
        { candidateIndex: 0, decision: "accept", pointerRepaired: true },
        { candidateIndex: 1, decision: "reject", rejectionReason: "quote_mismatch", remediationHint: "Re-quote the exact message text.", modelFixable: true },
        { candidateIndex: 2, decision: "reject", rejectionReason: "speaker_binding_missing", remediationHint: "Swap to evidence with a bound speaker or drop the pointer.", modelFixable: false }
      ],
      acceptedCount: 1,
      rejectedCount: 2
    })
  ).toMatchObject({ acceptedCount: 1, rejectedCount: 2 });

  expect(
    providerTraceSchema.parse({
      id: "provider_trace_1",
      workspaceId: "workspace_1",
      profileBuildRunId: "run_1",
      providerSurfaceId: "profile.extract.signal.v1",
      promptTemplateId: "prompt.profile.extract.signal.v1",
      jsonSchemaId: "schema.profile.extract.signal.output.v1",
      policyVersion: "policy.v1",
      modelRef: "model.v1",
      requestHash: "sha256:request",
      redactedRequest: { messageCount: 1 },
      redactedResponse: { signalCount: 1 },
      parseStatus: "parsed",
      tokenUsage: { total_tokens: 32 },
      latencyMs: 128,
      createdAt: now
    })
  ).toMatchObject({ parseStatus: "parsed" });

  expect(
    profileMergePatchSchema.parse({
      workspaceId: "workspace_1",
      profileBuildRunId: "run_1",
      targetRoleId: "role_1",
      verifiedSignalIds: ["signal_1"],
      sectionPatchRefs: ["patch_1"],
      warnings: [],
      createdAt: now
    })
  ).toMatchObject({ profileBuildRunId: "run_1" });

  expect(
    profileMergeModelOutputSchema.parse({
      decisions: [
        { observationRecordId: "observation_1", action: "add", subsection: "identityFacts" },
        { observationRecordId: "observation_2", action: "merge_into", subsection: "tonePatterns", targetItemId: "profile_pattern_1", revisedSummary: "Prefers concise, direct answers even under pressure." },
        { observationRecordId: "observation_3", action: "duplicate", subsection: "stanceOrPreference", targetItemId: "profile_pattern_2", topicKeyHint: "项目节奏" }
      ],
      sectionSummaries: [{ section: "dialogue_style", summary: "Concise, direct tone with fast repair moves." }],
      warnings: ["one observation was ambiguous"]
    })
  ).toMatchObject({ decisions: [{ action: "add" }, { action: "merge_into" }, { action: "duplicate" }] });

  expect(() =>
    profileMergeModelOutputSchema.parse({
      decisions: [{ observationRecordId: "observation_1", action: "rewrite_document", subsection: "identityFacts" }]
    })
  ).toThrow();
  expect(() =>
    profileMergeModelOutputSchema.parse({
      decisions: [{ observationRecordId: "observation_1", action: "add", subsection: "identityFacts", revisedSummary: "x".repeat(301) }]
    })
  ).toThrow();
  expect(() =>
    profileMergeModelOutputSchema.parse({
      decisions: [{ observationRecordId: "observation_1", action: "add", subsection: "identityFacts", personaCommitId: "commit_1" }]
    })
  ).toThrow();

  const personaDocument = personaDocumentSchema.parse(validPersonaDocument());
  expect(personaDocument).toMatchObject({
    personaCommitId: "commit_1"
  });

  const personaCommit = personaVersionCommitSchema.parse({
    id: "commit_1",
    workspaceId: "workspace_1",
    targetRoleId: "role_1",
    commitNumber: 1,
    trigger: "conversation_profile_merge",
    sourceManifestHash: "sha256:source",
    profileDocumentHash: "sha256:profile",
    createdAt: now
  });
  expect(personaCommit).toMatchObject({ trigger: "conversation_profile_merge" });

  const personaHead = personaHeadSchema.parse({
    workspaceId: "workspace_1",
    targetRoleId: "role_1",
    activeCommitId: "commit_1",
    updatedAt: now
  });
  expect(personaHead).toMatchObject({ activeCommitId: "commit_1" });

  expect(
    profilePreviewResponseSchema.parse({
      workspaceId: "workspace_1",
      targetRoles: [
        {
          id: "role_1",
          workspaceId: "workspace_1",
          displayName: "Alice",
          note: "Target owner",
          hasActivePersonaDocument: true,
          activeCommitId: "commit_1",
          activeCommitNumber: 1,
          activeCommitCreatedAt: now,
          createdAt: now,
          updatedAt: now
        }
      ],
      selectedTargetRoleId: "role_1",
      activeCommit: {
        personaDocumentId: "persona_doc_1",
        personaCommitId: "commit_1",
        commitNumber: 1,
        createdAt: now,
        sourceManifestHash: "sha256:source",
        profileDocumentHash: "sha256:profile",
        lastProfileBuildRunId: "run_1",
        changedSections: ["role_profile"],
        sourceDocumentCount: 1
      },
      versionTimeline: [
        {
          personaCommitId: "commit_1",
          commitNumber: 1,
          createdAt: now,
          isActive: true,
          isSelected: true,
          changedSections: ["role_profile"],
          sourceDocumentCount: 1
        }
      ],
      personaDocument,
      roleDisplayNames: {
        role_1: "Alice",
        role_2: "Bob"
      },
      sectionStatuses: {
        role_profile: "extracted",
        dialogue_style: "empty_no_evidence",
        topic_memory: "failed_provider"
      },
      noEvidenceReasons: {
        dialogue_style: "No dialogue style evidence in build scope."
      }
    })
  ).toMatchObject({
    selectedTargetRoleId: "role_1",
    activeCommit: { commitNumber: 1 },
    sectionStatuses: { role_profile: "extracted", dialogue_style: "empty_no_evidence", topic_memory: "failed_provider" },
    noEvidenceReasons: { dialogue_style: "No dialogue style evidence in build scope." }
  });

  expect(
    savePersonaVersionRequestSchema.parse({
      workspaceId: "workspace_1",
      profileBuildRunId: "run_1",
      targetRoleId: "role_1",
      documentVersion: "persona-document.v1",
      personaDocument,
      sourceManifest: { profileBuildRunId: "run_1" },
      profileChangeSummary: { changedSections: ["role_profile"] }
    })
  ).toMatchObject({ documentVersion: "persona-document.v1" });

  expect(
    savePersonaVersionResultSchema.parse({
      status: "completed",
      run: profileBuildRun,
      commit: personaCommit,
      document: personaDocument,
      head: personaHead,
      headMovementAuditId: "head_audit_1",
      documentHash: "sha256:profile"
    })
  ).toMatchObject({ status: "completed" });

  expect(
    headMovementAuditSchema.parse({
      id: "head_audit_1",
      workspaceId: "workspace_1",
      targetRoleId: "role_1",
      fromCommitId: "commit_0",
      toCommitId: "commit_1",
      reason: "restore",
      requestedBy: "user",
      createdAt: now
    })
  ).toMatchObject({ reason: "restore" });

  const restoreAudit = headMovementAuditSchema.parse({
    id: "head_audit_restore_1",
    workspaceId: "workspace_1",
    targetRoleId: "role_1",
    fromCommitId: "commit_1",
    toCommitId: "commit_0",
    reason: "restore",
    requestedBy: "user",
    createdAt: now
  });

  expect(
    restorePersonaHeadRequestSchema.parse({
      workspaceId: "workspace_1",
      targetRoleId: "role_1",
      toCommitId: "commit_0",
      requestedBy: "user"
    })
  ).toMatchObject({ toCommitId: "commit_0" });

  expect(
    restorePersonaHeadResultSchema.parse({
      head: personaHead,
      headMovementAudit: restoreAudit
    })
  ).toMatchObject({ headMovementAudit: { reason: "restore" } });

  expect(
    retentionCleanupResultSchema.parse({
      workspaceId: "workspace_1",
      profileBuildRunId: "run_1",
      discardedSourceDocumentIds: ["src_1"],
      redactedCanonicalMessageCount: 3
    })
  ).toMatchObject({ redactedCanonicalMessageCount: 3 });

  expect(
    profileBlockSchema.parse({
      blockId: "block_1",
      workspaceId: "workspace_1",
      roleId: "role_1",
      personaCommitId: "commit_1",
      section: "role_profile",
      content: "Role profile block"
    })
  ).toMatchObject({ section: "role_profile" });

  expect(listWorkspaceRolesToolInputSchema.parse({ workspaceId: "workspace_1" })).toMatchObject({ workspaceId: "workspace_1" });

  expect(
    getRoleProfileBlockInputSchema.parse({
      workspaceId: "workspace_1",
      roleId: "role_1",
      personaCommitId: "commit_1",
      section: "dialogue_style"
    })
  ).toMatchObject({ section: "dialogue_style" });

  expect(
    searchRelationshipMemoryInputSchema.parse({
      workspaceId: "workspace_1",
      roleId: "role_1",
      counterpartRoleId: "role_2",
      query: "shared history"
    })
  ).toMatchObject({ counterpartRoleId: "role_2", query: "shared history" });

  expect(
    searchTopicMemoryInputSchema.parse({
      workspaceId: "workspace_1",
      roleId: "role_1",
      topicKey: "planning",
      query: "planning cadence"
    })
  ).toMatchObject({ topicKey: "planning", query: "planning cadence" });

  expect(
    searchDecisionMemoryInputSchema.parse({
      workspaceId: "workspace_1",
      roleId: "role_1",
      subject: "escalation",
      query: "how they handled it"
    })
  ).toMatchObject({ subject: "escalation" });

  expect(listHistorySessionsInputSchema.parse({ workspaceId: "workspace_1", targetRoleId: "role_1" })).toMatchObject({
    targetRoleId: "role_1"
  });

  expect(profileReadToolOutputSchema.parse({ profileBlock: "[ProfileBlock]\\ncontent\\n[/ProfileBlock]" })).toMatchObject({
    profileBlock: "[ProfileBlock]\\ncontent\\n[/ProfileBlock]"
  });

  expect(
    replyStatusDecisionSchema.parse({
      status: "answered",
      reasonCode: "ok_profile_context",
      signalSource: "regex_fallback",
      profileBlockIds: ["block_1"]
    })
  ).toMatchObject({ status: "answered" });

  expect(getHistoryMessagesInputSchema.parse({ workspaceId: "workspace_1", sessionId: "session_1", limit: 50 })).toMatchObject({
    sessionId: "session_1",
    limit: 50
  });

  expect(
    personaReplySignalsSchema.parse({
      ambiguitySignals: ["ambiguous topic"],
      missingProfileSignals: [],
      topicHint: "planning"
    })
  ).toMatchObject({ topicHint: "planning" });

  expect(
    assessPersonaReplyStatusInputSchema.parse({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_1",
      resolvedRoleIds: ["role_1"],
      retrievedProfileBlockIds: ["block_1"],
      questionOrMessage: "How would they answer?",
      ambiguitySignals: [],
      missingProfileSignals: []
    })
  ).toMatchObject({ retrievedProfileBlockIds: ["block_1"] });

  expect(
    personaReplyGenerateInputSchema.parse({
      lockedReplyStatus: "answered",
      profileBlocks: ["[ProfileBlock]\\ncontent\\n[/ProfileBlock]"],
      historyBlocks: ["[HistoryBlock]\\ncontent\\n[/HistoryBlock]"],
      userMessage: "How would they answer?"
    })
  ).toMatchObject({ lockedReplyStatus: "answered", historyBlocks: ["[HistoryBlock]\\ncontent\\n[/HistoryBlock]"] });

  expect(
    personaChatFinalOutputSchema.parse({
      messageText: "I would answer from the profile.",
      optionalActionHint: "ask_user_to_clarify"
    })
  ).toMatchObject({ optionalActionHint: "ask_user_to_clarify" });

  expect(
    personaChatSessionSchema.parse({
      id: "session_1",
      workspaceId: "workspace_1",
      personaAgentId: "agent_1",
      targetRoleId: "role_1",
      defaultCommitId: "commit_1",
      status: "active",
      title: "Planning chat",
      createdAt: now,
      updatedAt: now
    })
  ).toMatchObject({ status: "active" });

  expect(
    startPersonaChatSessionRequestSchema.parse({
      targetRoleId: "role_1",
      defaultCommitId: "commit_1",
      title: "Planning chat"
    })
  ).toMatchObject({ targetRoleId: "role_1" });

  expect(
    startPersonaChatSessionResponseSchema.parse({
      session: {
        id: "session_1",
        workspaceId: "workspace_1",
        personaAgentId: "agent_1",
        targetRoleId: "role_1",
        defaultCommitId: "commit_1",
        status: "active",
        title: "Planning chat",
        createdAt: now,
        updatedAt: now
      },
      targetRole: {
        id: "role_1",
        workspaceId: "workspace_1",
        displayName: "Target person",
        note: "Profile owner",
        hasActivePersonaDocument: true,
        activeCommitId: "commit_1",
        activeCommitNumber: 1,
        activeCommitCreatedAt: now,
        createdAt: now,
        updatedAt: now
      },
      activeCommitId: "commit_1"
    })
  ).toMatchObject({ activeCommitId: "commit_1" });

  expect(
    personaChatSessionListResponseSchema.parse({
      sessions: [
        {
          id: "session_1",
          workspaceId: "workspace_1",
          personaAgentId: "agent_1",
          targetRoleId: "role_1",
          defaultCommitId: "commit_1",
          status: "active",
          title: "Planning chat",
          createdAt: now,
          updatedAt: now
        }
      ]
    })
  ).toMatchObject({ sessions: [{ id: "session_1" }] });

  expect(
    personaChatSessionDetailResponseSchema.parse({
      session: {
        id: "session_1",
        workspaceId: "workspace_1",
        personaAgentId: "agent_1",
        targetRoleId: "role_1",
        defaultCommitId: "commit_1",
        status: "active",
        title: "Planning chat",
        createdAt: now,
        updatedAt: now
      },
      targetRole: {
        id: "role_1",
        workspaceId: "workspace_1",
        displayName: "Target person",
        note: "Profile owner",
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
    })
  ).toMatchObject({ targetRole: { displayName: "Target person" } });

  expect(
    personaChatMessageSchema.parse({
      id: "message_1",
      sessionId: "session_1",
      sender: "assistant",
      channel: "chat",
      content: { kind: "text", text: "Hello" },
      replyStatus: "answered",
      createdAt: now
    })
  ).toMatchObject({ sender: "assistant", channel: "chat", content: { kind: "text", text: "Hello" } });

  // 084 cross-field invariants: tool_result requires sender 'tool'; tool messages are trace-only.
  expect(() =>
    personaChatMessageSchema.parse({
      id: "message_tool_bad",
      sessionId: "session_1",
      sender: "assistant",
      channel: "trace",
      content: { kind: "tool_result", toolCallId: "call_1", toolName: "search_topic_memory", toolKind: "profile_read", status: "succeeded", summary: {} },
      createdAt: now
    })
  ).toThrow();
  expect(
    personaChatMessageSchema.parse({
      id: "message_tool_ok",
      sessionId: "session_1",
      sender: "tool",
      channel: "trace",
      content: { kind: "tool_result", toolCallId: "call_1", toolName: "search_topic_memory", toolKind: "profile_read", status: "succeeded", summary: { profileBlockIds: ["block_1"] } },
      createdAt: now
    })
  ).toMatchObject({ sender: "tool", channel: "trace", content: { kind: "tool_result" } });

  expect(
    personaChatMessageListResponseSchema.parse({
      messages: [
        {
          id: "message_2",
          sessionId: "session_1",
          sender: "user",
          channel: "chat",
          content: { kind: "text", text: "Hello from the user" },
          createdAt: now
        }
      ]
    })
  ).toMatchObject({ messages: [{ sender: "user" }] });

  expect(sendPersonaChatMessageRequestSchema.parse({ messageText: "  Hello  " })).toEqual({ messageText: "Hello" });
  expect(() => sendPersonaChatMessageRequestSchema.parse({ messageText: "Hello", sender: "assistant" })).toThrow();
  expect(() => sendPersonaChatMessageRequestSchema.parse({ messageText: " " })).toThrow();

  expect(
    personaChatResponseStatusSchema.parse({
      sessionId: "session_1",
      userMessageId: "message_2",
      status: "pending"
    })
  ).toMatchObject({ status: "pending" });

  expect(
    personaChatOutboxSummarySchema.parse({
      id: "outbox_1",
      queueName: "chat-response",
      jobName: "generate_persona_chat_reply",
      jobId: "pm_chat_response_hash",
      idempotencyKey: "chat:session_1:message_2"
    })
  ).toMatchObject({ queueName: "chat-response" });

  expect(
    sendPersonaChatMessageResponseSchema.parse({
      message: {
        id: "message_2",
        sessionId: "session_1",
        sender: "user",
        channel: "chat",
        content: { kind: "text", text: "Hello from the user" },
        createdAt: now
      },
      responseStatus: {
        sessionId: "session_1",
        userMessageId: "message_2",
        status: "pending"
      },
      outbox: {
        id: "outbox_1",
        queueName: "chat-response",
        jobName: "generate_persona_chat_reply",
        jobId: "pm_chat_response_hash",
        idempotencyKey: "chat:session_1:message_2"
      }
    })
  ).toMatchObject({ responseStatus: { status: "pending" } });

  expect(
    personaChatToolCallSchema.parse({
      id: "tool_call_1",
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_0",
      toolName: "assess_persona_reply_status",
      toolKind: "reply_status",
      inputSummary: { profileBlockCount: 1 },
      outputSummary: { status: "answered" },
      status: "succeeded",
      createdAt: now
    })
  ).toMatchObject({ toolKind: "reply_status" });

  expect(
    personaChatTraceSchema.parse({
      id: "trace_1",
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_0",
      targetRoleIds: ["role_1"],
      usedPersonaCommitIds: ["commit_1"],
      usedProfileBlockIds: ["block_1"],
      toolCallTraceIds: ["tool_trace_1"],
      replyStatus: "answered",
      strategy: "langchain",
      fallbackReason: null,
      rounds: 2,
      stopReason: "completed",
      createdAt: now
    })
  ).toMatchObject({ replyStatus: "answered", strategy: "langchain", rounds: 2 });

  expect(
    agentChatTranscriptSourceSchema.parse({
      sourceKind: "agent_chat_transcript",
      workspaceId: "workspace_1",
      sessionId: "session_1",
      importPolicy: "user_messages_only_with_agent_context",
      allowedUpdateOwnerRoleId: "role_user",
      createdAt: now
    })
  ).toMatchObject({ sourceKind: "agent_chat_transcript" });

  expect(
    agentChatTranscriptImportRequestSchema.parse({
      sessionId: "session_1",
      allowedUpdateOwnerRoleId: "role_user",
      sourceDocumentId: "source_chat_1",
      retentionPolicy: "discard_after_successful_merge",
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      modelRef: "model.test"
    })
  ).toMatchObject({ allowedUpdateOwnerRoleId: "role_user" });

  expect(
    queueTaskSchema.parse({
      queueName: "chat-transcript-import",
      jobName: "import_agent_chat_transcript",
      payload: {
        workspaceId: "workspace_1",
        sessionId: "session_1",
        sourceDocumentId: "source_chat_1",
        allowedUpdateOwnerRoleId: "role_user",
        retentionPolicy: "discard_after_successful_merge",
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1"
      }
    })
  ).toMatchObject({ jobName: "import_agent_chat_transcript" });

  expect(
    agentChatTranscriptImportResultSchema.parse({
      transcriptSource: {
        sourceKind: "agent_chat_transcript",
        workspaceId: "workspace_1",
        sessionId: "session_1",
        importPolicy: "user_messages_only_with_agent_context",
        allowedUpdateOwnerRoleId: "role_user",
        createdAt: now
      },
      sourceDocument: {
        id: "source_chat_1",
        workspaceId: "workspace_1",
        sourceKind: "agent_chat_transcript",
        filename: "chat-session_1.jsonl",
        rawTextHash: "sha256:abc",
        retentionPolicy: "discard_after_successful_merge",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        createdAt: now
      },
      speakerBindings: [
        {
          id: "binding_1",
          workspaceId: "workspace_1",
          sourceDocumentId: "source_chat_1",
          sourceSpeakerId: "speaker_user",
          workspaceRoleId: "role_user",
          action: "bind_existing_target",
          status: "confirmed",
          confirmedByUser: true,
          updatedAt: now
        }
      ],
      canonicalMessageCount: 2,
      profileBuild: validStartProfileBuildResponse(),
      importPolicy: "user_messages_only_with_agent_context"
    })
  ).toMatchObject({ importPolicy: "user_messages_only_with_agent_context" });

  expect(
    traceIssueSchema.parse({
      id: "trace_issue_1",
      workspaceId: "workspace_1",
      traceScope: "chat",
      scopeId: "session_1",
      severity: "warning",
      issueCode: "reply_status_missing",
      message: "Reply status toolcall missing.",
      createdAt: now
    })
  ).toMatchObject({ traceScope: "chat" });

  expect(
    traceConsoleOverviewResponseSchema.parse({
      workspaceId: "workspace_1",
      imports: [
        {
          sourceDocumentId: "source_1",
          sourceKind: "uploaded_conversation",
          parseStatus: "parsed",
          lifecycleStatus: "staged",
          speakerCount: 2,
          canonicalMessageCount: 4,
          importQualityStatus: "parsed",
          createdAt: now
        }
      ],
      profileBuilds: [
        {
          profileBuildRunId: "run_1",
          status: "queued",
          sourceDocumentIds: ["source_1"],
          targetRoleIds: ["role_1"],
          stepCount: 7,
          workflowToolCallCount: 0,
          providerTraceCount: 0,
          createdAt: now,
          updatedAt: now
        }
      ],
      chatSessions: [
        {
          sessionId: "session_1",
          status: "active",
          targetRoleId: "role_1",
          messageCount: 2,
          toolCallCount: 1,
          traceCount: 1,
          updatedAt: now
        }
      ],
      queueOutbox: [
        {
          outboxId: "outbox_1",
          queueName: "profile-build",
          jobName: "start_profile_build",
          status: "pending",
          attemptCount: 0,
          createdAt: now
        }
      ],
      workerRuns: [],
      issues: []
    })
  ).toMatchObject({ workspaceId: "workspace_1" });

  const profileBuildResponse = startProfileBuildResponseSchema.parse(validStartProfileBuildResponse());
  expect(
    traceConsoleProfileBuildDetailResponseSchema.parse({
      run: profileBuildResponse.run,
      steps: profileBuildResponse.steps,
      workflowToolCalls: [],
      providerTraces: [],
      candidateDetail: {
        workspaceId: "workspace_1",
        profileBuildRunId: "run_1",
        summaries: [
          {
            targetRoleId: "role_1",
            section: "dialogue_style",
            totalCount: 2,
            acceptedCount: 1,
            rejectedCount: 1,
            rejectionReasons: [{ reason: "quote_mismatch", count: 1 }]
          }
        ],
        candidatesByTargetRole: [
          {
            targetRoleId: "role_1",
            sections: [
              {
                section: "dialogue_style",
                summary: {
                  targetRoleId: "role_1",
                  section: "dialogue_style",
                  totalCount: 2,
                  acceptedCount: 1,
                  rejectedCount: 1,
                  rejectionReasons: [{ reason: "quote_mismatch", count: 1 }]
                },
                observations: [
                  {
                    observationRecordId: "observation_accepted",
                    workspaceId: "workspace_1",
                    profileBuildRunId: "run_1",
                    targetRoleId: "role_1",
                    section: "dialogue_style",
                    claim: "Alice prefers concise replies.",
                    scope: { targetRoleHint: "Alice" },
                    verification: {
                      validationStatus: "accepted",
                      evidenceRefIds: ["evidence_1"],
                      evidenceRefs: [
                        {
                          evidenceRefId: "evidence_1",
                          sourceDocumentId: "source_1",
                          canonicalMessageId: "message_1",
                          sourceMessageId: "m1",
                          speakerRoleId: "role_1",
                          quote: "短一点就好",
                          quoteMatchStatus: "exact",
                          evidenceRole: "support",
                          createdAt: now
                        }
                      ]
                    },
                    createdAt: now
                  },
                  {
                    observationRecordId: "observation_rejected",
                    workspaceId: "workspace_1",
                    profileBuildRunId: "run_1",
                    targetRoleId: "role_1",
                    section: "dialogue_style",
                    claim: "Alice always wants 100% concise replies.",
                    scope: { targetRoleHint: "Alice" },
                    verification: {
                      validationStatus: "rejected",
                      rejectionReason: "quote_mismatch",
                      evidenceRefIds: [],
                      evidenceRefs: []
                    },
                    createdAt: now
                  }
                ]
              }
            ]
          }
        ]
      },
      mergeSummary: {},
      versionCommits: [],
      headMovements: [],
      issues: []
    })
  ).toMatchObject({ workflowToolCalls: [] });

  expect(
    traceConsoleChatDetailResponseSchema.parse({
      session: {
        id: "session_1",
        workspaceId: "workspace_1",
        personaAgentId: "agent_1",
        targetRoleId: "role_1",
        status: "active",
        createdAt: now,
        updatedAt: now
      },
      messages: [
        {
          id: "message_1",
          sessionId: "session_1",
          sender: "user",
          channel: "chat",
          content: { kind: "text", text: "Question" },
          createdAt: now
        }
      ],
      toolCalls: [],
      traces: [],
      replyStatusAudit: {
        statusToolCallCount: 1,
        personaMessageCount: 1,
        statusToolCallSeenBeforePersonaMessage: true
      },
      issues: []
    })
  ).toMatchObject({ replyStatusAudit: { statusToolCallSeenBeforePersonaMessage: true } });
}

// Verifies bulk workspace delete request guardrails.
function expectBulkWorkspaceDeleteRequestConstraints(): void {
  expect(() => bulkDeleteWorkspacesRequestSchema.parse({ workspaceIds: [] })).toThrow();
  expect(() => bulkDeleteWorkspacesRequestSchema.parse({ workspaceIds: ["workspace_1", "workspace_1"] })).toThrow();
  expect(() =>
    bulkDeleteWorkspacesRequestSchema.parse({
      workspaceIds: Array.from({ length: maxBulkDeleteWorkspaceCount + 1 }, (_, index) => `workspace_${index}`)
    })
  ).toThrow();
}

// Builds a valid queued profile-build response sample for nested parser tests.
function validStartProfileBuildResponse(): unknown {
  return {
    run: {
      id: "run_1",
      workspaceId: "workspace_1",
      sourceDocumentIds: ["source_chat_1"],
      targetRoleIds: ["role_user"],
      contextRoleIds: ["role_agent"],
      otherRoleIds: [],
      status: "queued",
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      modelRef: "model.test",
      resultSummary: {},
      warnings: [],
      createdAt: now,
      updatedAt: now
    },
    steps: [
      {
        id: "step_1",
        workspaceId: "workspace_1",
        profileBuildRunId: "run_1",
        stepName: "prepare_build",
        status: "succeeded",
        inputRef: {},
        outputSummary: {},
        createdAt: now
      }
    ],
    outbox: {
      id: "outbox_1",
      queueName: "profile-build",
      jobName: "start_profile_build",
      jobId: "job_1"
    }
  };
}

// Builds a compact valid PersonaDocument sample for parser tests.
function validPersonaDocument(): unknown {
  const fact = { factId: "fact_1", statement: "Alice works in design.", sourceSummary: "source" };
  const pattern = { patternId: "pattern_1", summary: "Prefers concise discussion." };

  return {
    workspaceId: "workspace_1",
    targetRoleId: "role_1",
    personaCommitId: "commit_1",
    roleProfile: {
      summary: "Alice is concise.",
      identityFacts: [fact],
      valuesAndMotivations: [pattern],
      preferencesAndBoundaries: [pattern]
    },
    dialogueStyleProfile: {
      summary: "Concise and direct.",
      tonePatterns: [pattern],
      expressionPatterns: [pattern],
      repairAndBoundaryPatterns: [pattern]
    },
    decisionActionProfile: {
      currentSummary: "累计 1 条决策记录。",
      records: [
        {
          entryId: "decision_record_1",
          importOrdinal: 1,
          sourceDocumentIds: ["source_1"],
          subject: "design review cadence",
          summary: "Runs a small experiment before committing.",
          content: "Alice decided to run a small experiment before committing to the redesign."
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: "role_2",
        currentSummary: "Works closely with Bob.（累计 1 段构建记录）",
        entries: [
          {
            entryId: "relationship_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: ["source_1"],
            summary: "Works closely with Bob.",
            knownFactsAboutCounterpart: [fact],
            interactionPatterns: [pattern],
            relationshipBoundaries: [pattern],
            perceivedCounterpartView: [
              {
                viewId: "perceived_view_1",
                statement: "Bob sees Alice as the decisive one.",
                evidenceRefs: [{ messageId: "message_1", quote: "你总是那个先拍板的人。" }]
              }
            ]
          }
        ]
      }
    ],
    topicMemories: [
      {
        topicKey: "design",
        normalizedTopic: "design",
        currentSummary: "Cares about design quality.（累计 1 段构建记录）",
        entries: [
          {
            entryId: "topic_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: ["source_1"],
            summary: "Cares about design quality.",
            stanceOrPreference: [pattern],
            ongoingThreads: [pattern]
          }
        ]
      }
    ]
  };
}

// Verifies invalid enum values and deprecated public output fields are rejected.
function expectInvalidDtoValuesToBeRejected(): void {
  expect(
    workspaceRoleSchema.safeParse({
      id: "role_1",
      workspaceId: "workspace_1",
      displayName: "Alice",
      note: "",
      profileClass: "friend",
      createdAt: now,
      updatedAt: now
    }).success
  ).toBe(false);

  expect(
    workspaceRoleSchema.safeParse({
      id: "role_1",
      workspaceId: "workspace_1",
      displayName: "Alice",
      note: "",
      profileClass: "other",
      createdAt: now,
      updatedAt: now
    }).success
  ).toBe(false);

  expect(
    confirmSpeakerBindingRequestSchema.safeParse({
      decisions: [
        {
          sourceSpeakerId: "speaker_1",
          action: "ignore"
        }
      ]
    }).success
  ).toBe(false);

  expect(
    personaChatFinalOutputSchema.safeParse({
      messageText: "hello",
      replyStatus: "answered"
    }).success
  ).toBe(false);
  expect(
    getHistoryMessagesInputSchema.safeParse({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      limit: 51
    }).success
  ).toBe(false);
  expect(
    getHistoryMessagesInputSchema.safeParse({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      unexpected: "blocked"
    }).success
  ).toBe(false);
  expect(
    personaReplySignalsSchema.safeParse({
      ambiguitySignals: Array.from({ length: 100 }, (_, index) => `ambiguous_${index}`),
      missingProfileSignals: [],
      topicHint: null
    }).success
  ).toBe(false);

  expect(
    profileExtractionSignalSetSchema.safeParse({
      signals: [
        {
          targetRoleHint: "Alice",
          section: "dialogue_style",
          workspaceId: "workspace_1",
          observations: [
            {
              claim: "Alice is concise.",
              evidencePointers: [{ messageId: "message_1", quote: "短一点就好" }]
            }
          ]
        }
      ]
    }).success
  ).toBe(false);
}

// Verifies all registered LLM-facing contracts satisfy v10 width gates.
function expectLlmFacingDtoWidthGates(): void {
  expect(llmFacingDtoContracts.length).toBeGreaterThan(0);

  for (const contract of llmFacingDtoContracts) {
    // Width cap raised 3 → 4 by ADR-019 B1: CandidateObservation gains the perceivedCounterpartView
    // model-authored string (evidence-gated counterpart view). Every other DTO stays at ≤ 3.
    expect(contract.modelAuthoredStringFields.length, contract.dtoName).toBeLessThanOrEqual(4);
    expect(contract.topLevelFields.length, contract.dtoName).toBeLessThanOrEqual(8);
  }
}

// Verifies strict LLM-facing schemas reject backend-owned or tool-owned fields.
function expectForbiddenModelFieldsToBeRejected(): void {
  expect(
    candidateObservationSchema.safeParse({
      claim: "Alice is concise.",
      evidencePointers: [{ messageId: "message_1", quote: "短一点就好" }],
      workspaceId: "workspace_1"
    }).success
  ).toBe(false);

  expect(
    personaChatFinalOutputSchema.safeParse({
      messageText: "I can answer.",
      replyStatus: "answered"
    }).success
  ).toBe(false);
}

// Verifies backend-owned DTO registrations cover every top-level field with an allowed owner.
function expectBackendOwnershipCoverage(): void {
  expect(backendOwnedDtoContracts.length).toBeGreaterThan(0);

  for (const contract of backendOwnedDtoContracts) {
    for (const field of contract.topLevelFields) {
      expect(contract.fieldOwnership, contract.dtoName).toHaveProperty(field);
      const fieldOwnership = contract.fieldOwnership as Readonly<Record<string, string>>;
      expect(allowedFieldOwners.has(fieldOwnership[field] ?? ""), `${contract.dtoName}.${field}`).toBe(true);
    }
  }
}

// Verifies deprecated v8/v9 DTO names are not exported as product contracts.
function expectDeprecatedDtoNamesToStayUnexported(): void {
  expect(llmFacingDtoContracts.map((contract) => contract.dtoName)).not.toContain("PersonaSnapshot");
  expect(backendOwnedDtoContracts.map((contract) => contract.dtoName)).not.toContain("EvidenceGap");
  expect(backendOwnedDtoContracts.map((contract) => contract.dtoName)).not.toContain("PersonaAnswerMode");
}

// Verifies workspace display name requests enforce the 15-character product limit.
function expectWorkspaceDisplayNameLimit(): void {
  expect(workspaceDisplayNameMaxLength).toBe(15);
  expect(createWorkspaceRequestSchema.parse({ displayName: "工作区名称一二三四五六七八九十" })).toMatchObject({
    displayName: "工作区名称一二三四五六七八九十"
  });
  expect(createWorkspaceRequestSchema.parse({ displayName: "  Padded name  " })).toMatchObject({
    displayName: "  Padded name  "
  });
  expect(() => createWorkspaceRequestSchema.parse({ displayName: "Sixteen chars!!!" })).toThrow();
  expect(() => createWorkspaceRequestSchema.parse({ displayName: "   " })).toThrow();
  expect(() => updateWorkspaceRequestSchema.parse({ displayName: "abcdefghijklmnop" })).toThrow();
}

// Verifies the workspace detail response can carry the optional active profile summary.
function expectWorkspaceResponseActiveProfile(): void {
  const workspaceRecord = workspaceRecordSchema.parse({
    id: "workspace_head",
    displayName: "Head Workspace",
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now
  });
  expect(
    workspaceResponseSchema.parse({
      workspace: workspaceRecord,
      activeProfile: { commitNumber: 3, targetRoleDisplayName: "Alice", activeHeadCount: 1 }
    })
  ).toMatchObject({ activeProfile: { commitNumber: 3 } });
  expect(workspaceResponseSchema.parse({ workspace: workspaceRecord })).toMatchObject({
    workspace: { id: "workspace_head" }
  });
}

test("enforces workspace display name 15-character limit", expectWorkspaceDisplayNameLimit);
test("carries optional active profile in workspace detail response", expectWorkspaceResponseActiveProfile);

test("parses canonical PersonaMemory v10 DTOs", expectCanonicalDtoSchemasToParse);
test("validates bulk workspace delete request constraints", expectBulkWorkspaceDeleteRequestConstraints);
test("rejects invalid DTO values and status overwrite attempts", expectInvalidDtoValuesToBeRejected);
test("enforces LLM-facing DTO width gates", expectLlmFacingDtoWidthGates);
test("rejects forbidden backend-owned fields in model outputs", expectForbiddenModelFieldsToBeRejected);
test("covers backend-owned DTO field ownership", expectBackendOwnershipCoverage);
test("keeps deprecated DTO names out of product contracts", expectDeprecatedDtoNamesToStayUnexported);
