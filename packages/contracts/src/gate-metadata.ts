// DTO gate metadata and field ownership matrices for PersonaMemory v10 contracts.
export const fieldOwnerValues = [
  "model",
  "tool",
  "orchestrator",
  "validator",
  "merger",
  "db",
  "user_action",
  "policy"
] as const;

export type FieldOwner = (typeof fieldOwnerValues)[number];

export type LlmFacingDtoContract = Readonly<{
  dtoName: string;
  topLevelFields: readonly string[];
  modelAuthoredStringFields: readonly string[];
  forbiddenFields: readonly string[];
}>;

export type BackendOwnedDtoContract = Readonly<{
  dtoName: string;
  topLevelFields: readonly string[];
  fieldOwnership: Readonly<Record<string, FieldOwner>>;
}>;

export const forbiddenModelAuthoredFields = [
  "id",
  "workspaceId",
  "sourceDocumentId",
  "sourceSpeakerId",
  "workspaceRoleId",
  "targetRoleId",
  "roleId",
  "personaCommitId",
  "commitId",
  "createdAt",
  "updatedAt",
  "status",
  "replyStatus",
  "profileClass",
  "validationStatus",
  "lifecycleStatus",
  "evidenceRefs",
  "roleProfile",
  "dialogueStyleProfile",
  "decisionActionProfile",
  "relationshipMemories",
  "topicMemories"
] as const;

export const llmFacingDtoContracts = [
  {
    dtoName: "CandidateObservation",
    topLevelFields: ["claim", "evidencePointers", "scopeHint", "perceivedCounterpartView"],
    modelAuthoredStringFields: ["claim", "evidencePointers.quote", "scopeHint.*Label", "perceivedCounterpartView"],
    forbiddenFields: forbiddenModelAuthoredFields
  },
  {
    dtoName: "PersonaChatFinalOutput",
    topLevelFields: ["messageText", "optionalActionHint"],
    modelAuthoredStringFields: ["messageText"],
    forbiddenFields: forbiddenModelAuthoredFields
  },
  {
    dtoName: "ProfileMergeModelOutput",
    topLevelFields: ["decisions", "sectionSummaries", "warnings"],
    modelAuthoredStringFields: ["decisions.revisedSummary", "decisions.topicKeyHint", "sectionSummaries.summary"],
    forbiddenFields: forbiddenModelAuthoredFields
  },
  {
    dtoName: "ProfileSectionExtractionEmit",
    topLevelFields: ["signals", "noEvidence", "noEvidenceReason", "warnings"],
    modelAuthoredStringFields: ["noEvidenceReason", "warnings"],
    forbiddenFields: forbiddenModelAuthoredFields
  }
] as const satisfies readonly LlmFacingDtoContract[];

export const backendOwnedDtoContracts = [
  {
    dtoName: "WorkspaceRecord",
    topLevelFields: ["id", "displayName", "createdAt", "updatedAt", "lastActivityAt"],
    fieldOwnership: {
      id: "db",
      displayName: "user_action",
      createdAt: "db",
      updatedAt: "db",
      lastActivityAt: "db"
    }
  },
  {
    dtoName: "BulkDeleteWorkspacesRequest",
    topLevelFields: ["workspaceIds"],
    fieldOwnership: {
      workspaceIds: "user_action"
    }
  },
  {
    dtoName: "BulkDeleteWorkspacesResponse",
    topLevelFields: ["deletedWorkspaceIds", "deletedAt"],
    fieldOwnership: {
      deletedWorkspaceIds: "db",
      deletedAt: "db"
    }
  },
  {
    dtoName: "ConversationSourceImportRequest",
    topLevelFields: ["sourceKind", "sourceFormat", "filename", "rawText", "retentionPolicy"],
    fieldOwnership: {
      sourceKind: "user_action",
      sourceFormat: "user_action",
      filename: "user_action",
      rawText: "user_action",
      retentionPolicy: "policy"
    }
  },
  {
    dtoName: "SourceDocument",
    topLevelFields: [
      "id",
      "workspaceId",
      "sourceKind",
      "filename",
      "rawTextHash",
      "retentionPolicy",
      "parseStatus",
      "lifecycleStatus",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sourceKind: "user_action",
      filename: "user_action",
      rawTextHash: "validator",
      retentionPolicy: "policy",
      parseStatus: "validator",
      lifecycleStatus: "policy",
      createdAt: "db"
    }
  },
  {
    dtoName: "SourceSpeaker",
    topLevelFields: [
      "id",
      "workspaceId",
      "sourceDocumentId",
      "sourceSpeakerLabel",
      "sampleText",
      "messageCount",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sourceDocumentId: "orchestrator",
      sourceSpeakerLabel: "validator",
      sampleText: "validator",
      messageCount: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "CanonicalConversationMessage",
    topLevelFields: [
      "id",
      "workspaceId",
      "sourceDocumentId",
      "sourceMessageId",
      "orderIndex",
      "timestamp",
      "sourceSpeakerLabel",
      "text",
      "replyTo",
      "sourceSpan",
      "parserQuality",
      "messageType",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sourceDocumentId: "orchestrator",
      sourceMessageId: "validator",
      orderIndex: "validator",
      timestamp: "validator",
      sourceSpeakerLabel: "validator",
      text: "validator",
      replyTo: "validator",
      sourceSpan: "validator",
      parserQuality: "validator",
      messageType: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "ImportQualityReport",
    topLevelFields: ["id", "workspaceId", "sourceDocumentId", "report", "createdAt"],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sourceDocumentId: "orchestrator",
      report: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "ConversationSourceImportResponse",
    topLevelFields: ["sourceDocument", "speakerCount", "canonicalMessageCount", "storageUri", "importQuality"],
    fieldOwnership: {
      sourceDocument: "db",
      speakerCount: "validator",
      canonicalMessageCount: "validator",
      storageUri: "validator",
      importQuality: "validator"
    }
  },
  {
    dtoName: "SourceBindingSummary",
    topLevelFields: [
      "sourceDocumentId",
      "filename",
      "parseStatus",
      "lifecycleStatus",
      "bindingStatus",
      "canDelete",
      "speakerCount",
      "confirmedBindingCount",
      "canonicalMessageCount",
      "createdAt"
    ],
    fieldOwnership: {
      sourceDocumentId: "db",
      filename: "db",
      parseStatus: "db",
      lifecycleStatus: "db",
      bindingStatus: "db",
      canDelete: "policy",
      speakerCount: "db",
      confirmedBindingCount: "db",
      canonicalMessageCount: "db",
      createdAt: "db"
    }
  },
  {
    dtoName: "SourceBindingSummaryListResponse",
    topLevelFields: ["sources"],
    fieldOwnership: {
      sources: "db"
    }
  },
  {
    dtoName: "WorkspaceRole",
    topLevelFields: ["id", "workspaceId", "displayName", "note", "profileClass", "identityKind", "createdAt", "updatedAt"],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      displayName: "user_action",
      note: "user_action",
      profileClass: "user_action",
      identityKind: "user_action",
      createdAt: "db",
      updatedAt: "db"
    }
  },
  {
    dtoName: "CreateWorkspaceRoleRequest",
    topLevelFields: ["displayName", "note", "profileClass", "identityKind"],
    fieldOwnership: {
      displayName: "user_action",
      note: "user_action",
      profileClass: "user_action",
      identityKind: "user_action"
    }
  },
  {
    dtoName: "UpdateWorkspaceRoleRequest",
    topLevelFields: ["displayName", "note"],
    fieldOwnership: {
      displayName: "user_action",
      note: "user_action"
    }
  },
  {
    dtoName: "WorkspaceRoleResponse",
    topLevelFields: ["role"],
    fieldOwnership: {
      role: "db"
    }
  },
  {
    dtoName: "WorkspaceRoleListResponse",
    topLevelFields: ["roles"],
    fieldOwnership: {
      roles: "db"
    }
  },
  {
    dtoName: "SpeakerRoleBinding",
    topLevelFields: [
      "id",
      "workspaceId",
      "sourceDocumentId",
      "sourceSpeakerId",
      "workspaceRoleId",
      "action",
      "status",
      "confirmedByUser",
      "updatedAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sourceDocumentId: "orchestrator",
      sourceSpeakerId: "orchestrator",
      workspaceRoleId: "user_action",
      action: "user_action",
      status: "user_action",
      confirmedByUser: "user_action",
      updatedAt: "db"
    }
  },
  {
    dtoName: "ConfirmSpeakerBindingRequest",
    topLevelFields: ["decisions"],
    fieldOwnership: {
      decisions: "user_action"
    }
  },
  {
    dtoName: "ConfirmSpeakerBindingResponse",
    topLevelFields: ["bindings", "workspaceRoles"],
    fieldOwnership: {
      bindings: "db",
      workspaceRoles: "db"
    }
  },
  {
    dtoName: "SourceSpeakerListResponse",
    topLevelFields: ["sourceSpeakers", "bindings"],
    fieldOwnership: {
      sourceSpeakers: "db",
      bindings: "db"
    }
  },
  {
    dtoName: "ProfileBuildScope",
    topLevelFields: [
      "workspaceId",
      "sourceDocumentIds",
      "targetRoleIds",
      "contextRoleIds",
      "otherRoleIds",
      "policyVersion"
    ],
    fieldOwnership: {
      workspaceId: "orchestrator",
      sourceDocumentIds: "orchestrator",
      targetRoleIds: "orchestrator",
      contextRoleIds: "orchestrator",
      otherRoleIds: "orchestrator",
      policyVersion: "policy"
    }
  },
  {
    dtoName: "StartProfileBuildRequest",
    topLevelFields: [
      "sourceDocumentIds",
      "targetRoleIds",
      "contextRoleIds",
      "otherRoleIds",
      "policyVersion",
      "promptVersion",
      "modelRef"
    ],
    fieldOwnership: {
      sourceDocumentIds: "user_action",
      targetRoleIds: "user_action",
      contextRoleIds: "user_action",
      otherRoleIds: "user_action",
      policyVersion: "policy",
      promptVersion: "policy",
      modelRef: "policy"
    }
  },
  {
    dtoName: "ProfileBuildRun",
    topLevelFields: [
      "id",
      "workspaceId",
      "sourceDocumentIds",
      "targetRoleIds",
      "contextRoleIds",
      "otherRoleIds",
      "status",
      "policyVersion",
      "promptVersion",
      "modelRef",
      "resultSummary",
      "warnings",
      "createdAt",
      "updatedAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sourceDocumentIds: "user_action",
      targetRoleIds: "user_action",
      contextRoleIds: "user_action",
      otherRoleIds: "user_action",
      status: "orchestrator",
      policyVersion: "policy",
      promptVersion: "policy",
      modelRef: "policy",
      resultSummary: "orchestrator",
      warnings: "validator",
      createdAt: "db",
      updatedAt: "db"
    }
  },
  {
    dtoName: "ProfileBuildStep",
    topLevelFields: [
      "id",
      "workspaceId",
      "profileBuildRunId",
      "stepName",
      "status",
      "inputRef",
      "outputSummary",
      "errorSummary",
      "startedAt",
      "finishedAt",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      stepName: "orchestrator",
      status: "orchestrator",
      inputRef: "orchestrator",
      outputSummary: "orchestrator",
      errorSummary: "validator",
      startedAt: "db",
      finishedAt: "db",
      createdAt: "db"
    }
  },
  {
    dtoName: "WorkflowToolCall",
    topLevelFields: [
      "id",
      "workspaceId",
      "profileBuildRunId",
      "toolName",
      "toolKind",
      "inputSummary",
      "outputSummary",
      "status",
      "idempotencyKey",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      toolName: "tool",
      toolKind: "tool",
      inputSummary: "orchestrator",
      outputSummary: "tool",
      status: "tool",
      idempotencyKey: "orchestrator",
      createdAt: "db"
    }
  },
  {
    dtoName: "ProviderTrace",
    topLevelFields: [
      "id",
      "workspaceId",
      "profileBuildRunId",
      "providerSurfaceId",
      "promptTemplateId",
      "jsonSchemaId",
      "policyVersion",
      "modelRef",
      "requestHash",
      "redactedRequest",
      "redactedResponse",
      "parseStatus",
      "rejectionReason",
      "tokenUsage",
      "latencyMs",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      providerSurfaceId: "policy",
      promptTemplateId: "policy",
      jsonSchemaId: "policy",
      policyVersion: "policy",
      modelRef: "policy",
      requestHash: "validator",
      redactedRequest: "orchestrator",
      redactedResponse: "validator",
      parseStatus: "validator",
      rejectionReason: "validator",
      tokenUsage: "validator",
      latencyMs: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "StartProfileBuildResponse",
    topLevelFields: ["run", "steps", "outbox"],
    fieldOwnership: {
      run: "db",
      steps: "db",
      outbox: "db"
    }
  },
  {
    dtoName: "ProfileCandidateObservationView",
    topLevelFields: [
      "observationRecordId",
      "workspaceId",
      "profileBuildRunId",
      "targetRoleId",
      "section",
      "claim",
      "scope",
      "verification",
      "createdAt"
    ],
    fieldOwnership: {
      observationRecordId: "db",
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      targetRoleId: "validator",
      section: "validator",
      claim: "validator",
      scope: "validator",
      verification: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "ProfileVerificationResultView",
    topLevelFields: ["validationStatus", "rejectionReason", "evidenceRefIds", "evidenceRefs"],
    fieldOwnership: {
      validationStatus: "validator",
      rejectionReason: "validator",
      evidenceRefIds: "validator",
      evidenceRefs: "validator"
    }
  },
  {
    dtoName: "ProfileDomainCandidateSummary",
    topLevelFields: ["targetRoleId", "section", "totalCount", "acceptedCount", "rejectedCount", "rejectionReasons"],
    fieldOwnership: {
      targetRoleId: "validator",
      section: "validator",
      totalCount: "validator",
      acceptedCount: "validator",
      rejectedCount: "validator",
      rejectionReasons: "validator"
    }
  },
  {
    dtoName: "ProfileBuildCandidateDetailResponse",
    topLevelFields: ["workspaceId", "profileBuildRunId", "summaries", "candidatesByTargetRole"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      summaries: "validator",
      candidatesByTargetRole: "validator"
    }
  },
  {
    dtoName: "TraceConsoleProfileBuildExplainabilityResponse",
    topLevelFields: [
      "run",
      "steps",
      "workflowToolCalls",
      "providerTraces",
      "candidateDetail",
      "mergeSummary",
      "versionCommits",
      "headMovements",
      "retentionResult",
      "issues",
      "stepViews",
      "domainProgress"
    ],
    fieldOwnership: {
      run: "db",
      steps: "db",
      workflowToolCalls: "db",
      providerTraces: "validator",
      candidateDetail: "validator",
      mergeSummary: "orchestrator",
      versionCommits: "db",
      headMovements: "db",
      retentionResult: "db",
      issues: "validator",
      stepViews: "orchestrator",
      domainProgress: "validator"
    }
  },
  {
    dtoName: "ProfileMergePatch",
    topLevelFields: [
      "workspaceId",
      "profileBuildRunId",
      "targetRoleId",
      "verifiedSignalIds",
      "sectionPatchRefs",
      "warnings",
      "createdAt"
    ],
    fieldOwnership: {
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      targetRoleId: "orchestrator",
      verifiedSignalIds: "validator",
      sectionPatchRefs: "merger",
      warnings: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "SavePersonaVersionRequest",
    topLevelFields: [
      "workspaceId",
      "profileBuildRunId",
      "targetRoleId",
      "documentVersion",
      "personaDocument",
      "sourceManifest",
      "profileChangeSummary"
    ],
    fieldOwnership: {
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      targetRoleId: "orchestrator",
      documentVersion: "policy",
      personaDocument: "merger",
      sourceManifest: "orchestrator",
      profileChangeSummary: "merger"
    }
  },
  {
    dtoName: "SavePersonaVersionResult",
    topLevelFields: ["status", "run", "commit", "document", "head", "headMovementAuditId", "documentHash"],
    fieldOwnership: {
      status: "orchestrator",
      run: "db",
      commit: "db",
      document: "db",
      head: "db",
      headMovementAuditId: "db",
      documentHash: "validator"
    }
  },
  {
    dtoName: "RestorePersonaHeadRequest",
    topLevelFields: ["workspaceId", "targetRoleId", "toCommitId", "requestedBy"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      targetRoleId: "user_action",
      toCommitId: "user_action",
      requestedBy: "user_action"
    }
  },
  {
    dtoName: "RestorePersonaHeadResult",
    topLevelFields: ["head", "headMovementAudit"],
    fieldOwnership: {
      head: "db",
      headMovementAudit: "db"
    }
  },
  {
    dtoName: "RetentionCleanupResult",
    topLevelFields: ["workspaceId", "profileBuildRunId", "discardedSourceDocumentIds", "redactedCanonicalMessageCount"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      profileBuildRunId: "orchestrator",
      discardedSourceDocumentIds: "policy",
      redactedCanonicalMessageCount: "policy"
    }
  },
  {
    dtoName: "ListWorkspaceRolesToolInput",
    topLevelFields: ["workspaceId"],
    fieldOwnership: {
      workspaceId: "orchestrator"
    }
  },
  {
    dtoName: "GetRoleProfileBlockInput",
    topLevelFields: ["workspaceId", "roleId", "personaCommitId", "section"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      roleId: "orchestrator",
      personaCommitId: "orchestrator",
      section: "orchestrator"
    }
  },
  {
    dtoName: "SearchRelationshipMemoryInput",
    topLevelFields: ["workspaceId", "roleId", "personaCommitId", "counterpartRoleId", "query"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      roleId: "orchestrator",
      personaCommitId: "orchestrator",
      counterpartRoleId: "tool",
      query: "tool"
    }
  },
  {
    dtoName: "SearchTopicMemoryInput",
    topLevelFields: ["workspaceId", "roleId", "personaCommitId", "topicKey", "query"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      roleId: "orchestrator",
      personaCommitId: "orchestrator",
      topicKey: "tool",
      query: "tool"
    }
  },
  {
    dtoName: "SearchDecisionMemoryInput",
    topLevelFields: ["workspaceId", "roleId", "personaCommitId", "subject", "query"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      roleId: "orchestrator",
      personaCommitId: "orchestrator",
      subject: "tool",
      query: "tool"
    }
  },
  {
    dtoName: "ListHistorySessionsInput",
    topLevelFields: ["workspaceId", "targetRoleId"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      targetRoleId: "orchestrator"
    }
  },
  {
    dtoName: "GetHistoryMessagesInput",
    topLevelFields: ["workspaceId", "sessionId", "beforeMessageId", "limit"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      sessionId: "tool",
      beforeMessageId: "tool",
      limit: "tool"
    }
  },
  {
    dtoName: "ProfileReadToolOutput",
    topLevelFields: ["profileBlock", "retrievalMeta"],
    fieldOwnership: {
      profileBlock: "tool",
      retrievalMeta: "db"
    }
  },
  {
    dtoName: "AssessPersonaReplyStatusInput",
    topLevelFields: [
      "workspaceId",
      "sessionId",
      "userMessageId",
      "resolvedRoleIds",
      "retrievedProfileBlockIds",
      "questionOrMessage",
      "ambiguitySignals",
      "missingProfileSignals"
    ],
    fieldOwnership: {
      workspaceId: "orchestrator",
      sessionId: "orchestrator",
      userMessageId: "orchestrator",
      resolvedRoleIds: "tool",
      retrievedProfileBlockIds: "tool",
      questionOrMessage: "user_action",
      ambiguitySignals: "tool",
      missingProfileSignals: "tool"
    }
  },
  {
    dtoName: "PersonaReplyGenerateInput",
    topLevelFields: ["lockedReplyStatus", "profileBlocks", "historyBlocks", "userMessage", "personaIdentity"],
    fieldOwnership: {
      lockedReplyStatus: "tool",
      profileBlocks: "tool",
      historyBlocks: "orchestrator",
      userMessage: "user_action",
      personaIdentity: "orchestrator"
    }
  },
  {
    dtoName: "PersonaDocument",
    topLevelFields: [
      "workspaceId",
      "targetRoleId",
      "personaCommitId",
      "roleProfile",
      "dialogueStyleProfile",
      "decisionActionProfile",
      "relationshipMemories",
      "topicMemories"
    ],
    fieldOwnership: {
      workspaceId: "orchestrator",
      targetRoleId: "orchestrator",
      personaCommitId: "db",
      roleProfile: "merger",
      dialogueStyleProfile: "merger",
      decisionActionProfile: "merger",
      relationshipMemories: "merger",
      topicMemories: "merger"
    }
  },
  {
    dtoName: "PersonaVersionCommit",
    topLevelFields: [
      "id",
      "workspaceId",
      "targetRoleId",
      "commitNumber",
      "parentCommitId",
      "trigger",
      "sourceManifestHash",
      "profileDocumentHash",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      targetRoleId: "orchestrator",
      commitNumber: "db",
      parentCommitId: "db",
      trigger: "policy",
      sourceManifestHash: "validator",
      profileDocumentHash: "validator",
      createdAt: "db"
    }
  },
  {
    dtoName: "ProfilePreviewTargetRole",
    topLevelFields: [
      "id",
      "workspaceId",
      "displayName",
      "note",
      "hasActivePersonaDocument",
      "activeCommitId",
      "activeCommitNumber",
      "activeCommitCreatedAt",
      "createdAt",
      "updatedAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      displayName: "user_action",
      note: "user_action",
      hasActivePersonaDocument: "db",
      activeCommitId: "db",
      activeCommitNumber: "db",
      activeCommitCreatedAt: "db",
      createdAt: "db",
      updatedAt: "db"
    }
  },
  {
    dtoName: "ProfilePreviewCommitMetadata",
    topLevelFields: [
      "personaDocumentId",
      "personaCommitId",
      "commitNumber",
      "parentCommitId",
      "createdAt",
      "sourceManifestHash",
      "profileDocumentHash",
      "lastProfileBuildRunId",
      "changedSections",
      "sourceDocumentCount"
    ],
    fieldOwnership: {
      personaDocumentId: "db",
      personaCommitId: "db",
      commitNumber: "db",
      parentCommitId: "db",
      createdAt: "db",
      sourceManifestHash: "validator",
      profileDocumentHash: "validator",
      lastProfileBuildRunId: "orchestrator",
      changedSections: "merger",
      sourceDocumentCount: "orchestrator"
    }
  },
  {
    dtoName: "ProfilePreviewResponse",
    topLevelFields: [
      "workspaceId",
      "targetRoles",
      "selectedTargetRoleId",
      "emptyStateReason",
      "activeCommit",
      "personaDocument",
      "roleDisplayNames"
    ],
    fieldOwnership: {
      workspaceId: "orchestrator",
      targetRoles: "db",
      selectedTargetRoleId: "orchestrator",
      emptyStateReason: "orchestrator",
      activeCommit: "db",
      personaDocument: "db",
      roleDisplayNames: "db"
    }
  },
  {
    dtoName: "PersonaHead",
    topLevelFields: ["workspaceId", "targetRoleId", "activeCommitId", "updatedAt"],
    fieldOwnership: {
      workspaceId: "orchestrator",
      targetRoleId: "orchestrator",
      activeCommitId: "db",
      updatedAt: "db"
    }
  },
  {
    dtoName: "HeadMovementAudit",
    topLevelFields: [
      "id",
      "workspaceId",
      "targetRoleId",
      "fromCommitId",
      "toCommitId",
      "reason",
      "requestedBy",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      targetRoleId: "orchestrator",
      fromCommitId: "db",
      toCommitId: "user_action",
      reason: "user_action",
      requestedBy: "user_action",
      createdAt: "db"
    }
  },
  {
    dtoName: "ProfileBlock",
    topLevelFields: ["blockId", "workspaceId", "roleId", "personaCommitId", "section", "content"],
    fieldOwnership: {
      blockId: "tool",
      workspaceId: "orchestrator",
      roleId: "orchestrator",
      personaCommitId: "orchestrator",
      section: "tool",
      content: "tool"
    }
  },
  {
    dtoName: "ReplyStatusDecision",
    topLevelFields: ["status", "reasonCode", "profileBlockIds", "clarificationSlot", "shortBoundaryNote"],
    fieldOwnership: {
      status: "tool",
      reasonCode: "tool",
      profileBlockIds: "tool",
      clarificationSlot: "tool",
      shortBoundaryNote: "tool"
    }
  },
  {
    dtoName: "PersonaChatSession",
    topLevelFields: [
      "id",
      "workspaceId",
      "personaAgentId",
      "targetRoleId",
      "defaultCommitId",
      "status",
      "title", "summary", "interlocutorMode", "counterpartRoleId",
      "createdAt",
      "updatedAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      personaAgentId: "db",
      targetRoleId: "orchestrator",
      defaultCommitId: "orchestrator",
      status: "policy",
      title: "user_action",
      summary: "model",
      interlocutorMode: "user_action",
      counterpartRoleId: "user_action",
      createdAt: "db",
      updatedAt: "db"
    }
  },
  {
    dtoName: "PersonaChatMessage",
    topLevelFields: ["id", "sessionId", "sender", "text", "replyStatus", "createdAt"],
    fieldOwnership: {
      id: "db",
      sessionId: "orchestrator",
      sender: "orchestrator",
      text: "user_action",
      replyStatus: "tool",
      createdAt: "db"
    }
  },
  {
    dtoName: "PersonaChatToolCall",
    topLevelFields: [
      "id",
      "workspaceId",
      "sessionId",
      "userMessageId",
      "toolName",
      "toolKind",
      "inputSummary",
      "outputSummary",
      "status",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sessionId: "orchestrator",
      userMessageId: "orchestrator",
      toolName: "tool",
      toolKind: "tool",
      inputSummary: "tool",
      outputSummary: "tool",
      status: "tool",
      createdAt: "db"
    }
  },
  {
    dtoName: "PersonaChatTrace",
    topLevelFields: [
      "id",
      "workspaceId",
      "sessionId",
      "userMessageId",
      "targetRoleIds",
      "usedPersonaCommitIds",
      "usedProfileBlockIds",
      "toolCallTraceIds",
      "replyStatus",
      "strategy",
      "fallbackReason",
      "rounds",
      "stopReason",
      "createdAt"
    ],
    fieldOwnership: {
      id: "db",
      workspaceId: "orchestrator",
      sessionId: "orchestrator",
      userMessageId: "orchestrator",
      targetRoleIds: "tool",
      usedPersonaCommitIds: "tool",
      usedProfileBlockIds: "tool",
      toolCallTraceIds: "tool",
      replyStatus: "tool",
      strategy: "orchestrator",
      fallbackReason: "orchestrator",
      rounds: "orchestrator",
      stopReason: "orchestrator",
      createdAt: "db"
    }
  },
  {
    dtoName: "AgentChatTranscriptSource",
    topLevelFields: [
      "sourceKind",
      "workspaceId",
      "sessionId",
      "importPolicy",
      "allowedUpdateOwnerRoleId",
      "createdAt"
    ],
    fieldOwnership: {
      sourceKind: "policy",
      workspaceId: "orchestrator",
      sessionId: "user_action",
      importPolicy: "policy",
      allowedUpdateOwnerRoleId: "user_action",
      createdAt: "db"
    }
  }
] as const satisfies readonly BackendOwnedDtoContract[];
