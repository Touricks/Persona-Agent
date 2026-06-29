import type {
  WorkbenchEvidenceTrace,
  WorkbenchFieldBinding,
  WorkbenchReadiness
} from "@persona-agent/contracts";
import type { PersonaRepository } from "@persona-agent/db";

export interface WorkbenchReadinessDependencies {
  personaRepository: PersonaRepository;
}

export interface WorkbenchReadinessInput {
  workspaceId: WorkbenchReadiness["workspaceId"];
  personId: WorkbenchReadiness["personId"];
}

const answerPolicyVersion = "answer-policy-v1";

const formalFieldBindings: WorkbenchFieldBinding[] = [
  {
    fieldName: "question",
    ownerModule: "Answer",
    routeScope: "formal_answer",
    treatment: "editable_free_text",
    suppliedBy: "user"
  },
  {
    fieldName: "personaCommitId",
    ownerModule: "PersonaRepositoryCommit",
    routeScope: "formal_answer",
    treatment: "selector",
    suppliedBy: "versions"
  },
  {
    fieldName: "requestedMode",
    ownerModule: "AnswerPolicy",
    routeScope: "formal_answer",
    treatment: "hidden_service_state",
    suppliedBy: "answer-policy"
  },
  {
    fieldName: "sourceHash",
    ownerModule: "SourceDocument",
    routeScope: "formal_profile",
    treatment: "read_only",
    suppliedBy: "sourceManifest"
  },
  {
    fieldName: "evidenceRefId",
    ownerModule: "EvidenceRef",
    routeScope: "formal_profile",
    treatment: "read_only",
    suppliedBy: "evidence-trace"
  }
];

export async function buildWorkbenchReadiness(
  dependencies: WorkbenchReadinessDependencies,
  input: WorkbenchReadinessInput
): Promise<WorkbenchReadiness> {
  const [head, commits] = await Promise.all([
    dependencies.personaRepository.getHead(input.workspaceId),
    dependencies.personaRepository.listCommits(input.workspaceId)
  ]);
  const versions = await Promise.all(
    commits.map(async (commit) => {
      const document = await dependencies.personaRepository.getDocument(input.workspaceId, input.personId, commit.id);
      return {
        personaCommitId: commit.id,
        commitNumber: commit.commitNumber,
        trigger: commit.trigger,
        createdAt: commit.createdAt,
        isActiveHead: head?.activeCommitId === commit.id,
        hasPersonaDocument: Boolean(document),
        sourceDocumentIds: commit.sourceManifest.sourceDocumentIds,
        summaryLabel: `v${commit.commitNumber}${head?.activeCommitId === commit.id ? " active" : ""}`
      };
    })
  );
  const activeDocument = head?.activeCommitId
    ? await dependencies.personaRepository.getDocument(input.workspaceId, input.personId, head.activeCommitId)
    : null;
  const sourceDocuments = buildSourceDocumentOptions(commits);
  const blockers: WorkbenchReadiness["blockers"] = [];

  if (!sourceDocuments.length) {
    blockers.push({
      code: "source_import_missing",
      module: "SourceDocument",
      message: "No source document manifest is available for this workspace.",
      recoverability: "user_action_required"
    });
  }
  if (!head?.activeCommitId) {
    blockers.push({
      code: "persona_head_missing",
      module: "PersonaHead",
      message: "No active PersonaHead exists for this workspace.",
      recoverability: "user_action_required"
    });
  }
  if (head?.activeCommitId && !activeDocument) {
    blockers.push({
      code: "persona_document_missing",
      module: "PersonaDocument",
      message: "No PersonaDocument exists for the selected person at the active commit.",
      recoverability: "user_action_required"
    });
  }
  if (!versions.some((version) => version.hasPersonaDocument)) {
    blockers.push({
      code: "version_unavailable",
      module: "PersonaRepositoryCommit",
      message: "No commit version with a PersonaDocument is available for this person.",
      recoverability: "user_action_required"
    });
  }

  return {
    workspaceId: input.workspaceId,
    personId: input.personId,
    editableFields: ["question"],
    blockers,
    sourceDocuments,
    bindingSummary: {
      totalSpeakers: 0,
      confirmedCount: 0,
      unknownCount: 0,
      ignoredCount: 0,
      unresolvedSpeakerLabels: []
    },
    analysisLenses: [],
    evidencePipeline: {
      windowCount: 0,
      providerTraceCount: 0,
      validatedObservationCount: 0,
      rejectedObservationCount: 0,
      evidenceRefCount: 0,
      personEvidenceIndexCount: 0
    },
    ...(head
      ? {
          personaHead: {
            ...(head.activeCommitId ? { activeCommitId: head.activeCommitId } : {}),
            updatedAt: head.updatedAt
          }
        }
      : {}),
    versions,
    activeDocument: activeDocument
      ? {
          personaCommitId: activeDocument.personaCommitId,
          available: true,
          generatedAt: activeDocument.generatedAt
        }
      : {
          available: false
        },
    answerDefaults: {
      policyVersion: answerPolicyVersion,
      commitSelector: {
        kind: "active_head",
        ...(head?.activeCommitId ? { personaCommitId: head.activeCommitId } : {})
      }
    },
    fieldBindings: formalFieldBindings
  };
}

export async function buildWorkbenchEvidenceTrace(
  dependencies: WorkbenchReadinessDependencies,
  input: WorkbenchReadinessInput & { personaCommitId?: WorkbenchEvidenceTrace["personaCommitId"] }
): Promise<WorkbenchEvidenceTrace> {
  const head = input.personaCommitId ? null : await dependencies.personaRepository.getHead(input.workspaceId);
  return {
    workspaceId: input.workspaceId,
    personId: input.personId,
    ...(input.personaCommitId || head?.activeCommitId
      ? { personaCommitId: input.personaCommitId ?? head?.activeCommitId }
      : {}),
    observationRecords: [],
    evidenceRefs: [],
    evidenceWindows: [],
    providerTraces: [],
    timelineMessages: [],
    sourceDocuments: []
  };
}

function buildSourceDocumentOptions(
  commits: Awaited<ReturnType<PersonaRepository["listCommits"]>>
): WorkbenchReadiness["sourceDocuments"] {
  const byId = new Map<string, WorkbenchReadiness["sourceDocuments"][number]>();
  for (const commit of commits) {
    commit.sourceManifest.sourceDocumentIds.forEach((sourceDocumentId, index) => {
      if (byId.has(sourceDocumentId)) {
        return;
      }
      byId.set(sourceDocumentId, {
        sourceDocumentId,
        rawTextHash: commit.sourceManifest.sourceHashes[index] ?? "hash_unavailable",
        status: "commit_manifest",
        createdAt: commit.createdAt
      });
    });
  }
  return [...byId.values()];
}
