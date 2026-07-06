// Profile Preview repository tests for active and historical PersonaDocument dashboard reads.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { personaDocumentVersion } from "@persona-memory/contracts";
import { ProfileBuildRepository } from "./profile-build-repository";
import { ProfilePreviewRepository } from "./profile-preview-repository";
import { RoleRepository } from "./role-repository";
import { SourceImportRepository } from "./source-import-repository";
import { WorkspaceRepository } from "./workspace-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_profile_preview_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const workspaceRepository = new WorkspaceRepository(pool);
const sourceRepository = new SourceImportRepository(pool);
const roleRepository = new RoleRepository(pool);
const profileBuildRepository = new ProfileBuildRepository(pool);
const profilePreviewRepository = new ProfilePreviewRepository(pool);

interface PreviewBuildScope {
  contextRoleId: string;
  sourceDocumentId: string;
  targetRoleId: string;
  workspaceId: string;
}

interface PreviewCommitScope extends PreviewBuildScope {
  profileBuildRunId: string;
}

// Opens an isolated schema for Profile Preview repository integration tests.
beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
});

// Closes the pool and removes the isolated schema.
afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Verifies active preview returns target-only roles, five domains, commit metadata, and no raw quote fields.
async function expectActivePreviewReturnsSanitizedFiveDomainDocument(): Promise<void> {
  const scope = await createSavedPersonaVersion("commit_preview_active_1", "Active profile summary.");
  const preview = await profilePreviewRepository.getProfilePreview({ workspaceId: scope.workspaceId });
  const serializedPreview = JSON.stringify(preview);

  expect(preview.selectedTargetRoleId).toBe(scope.targetRoleId);
  expect(preview.targetRoles).toEqual([
    expect.objectContaining({
      id: scope.targetRoleId,
      displayName: "Preview Target",
      hasActivePersonaDocument: true,
      activeCommitId: "commit_preview_active_1",
      activeCommitNumber: 1
    })
  ]);
  expect(preview.activeCommit).toMatchObject({
    personaCommitId: "commit_preview_active_1",
    commitNumber: 1,
    lastProfileBuildRunId: scope.profileBuildRunId,
    changedSections: ["role_profile"],
    sourceDocumentCount: 1
  });
  expect(preview.versionTimeline).toEqual([
    expect.objectContaining({
      personaCommitId: "commit_preview_active_1",
      commitNumber: 1,
      isActive: true,
      isSelected: true,
      changedSections: ["role_profile"],
      sourceDocumentCount: 1
    })
  ]);
  expect(preview.personaDocument).toMatchObject({
    workspaceId: scope.workspaceId,
    targetRoleId: scope.targetRoleId,
    personaCommitId: "commit_preview_active_1",
    roleProfile: { summary: "Active profile summary." },
    dialogueStyleProfile: { summary: "Direct dialogue." },
    decisionActionProfile: { currentSummary: "Evidence-oriented decisions." },
    relationshipMemories: [{ counterpartRoleId: scope.contextRoleId }],
    topicMemories: [{ normalizedTopic: "Planning" }]
  });
  // Relationship memory keeps its file-style layering (currentSummary + append-only entries) while every
  // entry is sanitized: counterpart facts stay visible but evidence-quote examples and fact source
  // summaries are stripped inside each entry so Preview never leaks raw source.
  const previewedRelationship = preview.personaDocument?.relationshipMemories[0];
  expect(previewedRelationship).toMatchObject({
    counterpartRoleId: scope.contextRoleId,
    currentSummary: "Target -> context relationship.",
    entries: [
      expect.objectContaining({
        importOrdinal: 1,
        summary: "Target -> context relationship.",
        knownFactsAboutCounterpart: [{ factId: "fact_1", statement: "Target prefers practical answers." }]
      })
    ]
  });
  expect(JSON.stringify(previewedRelationship)).not.toContain("examples");
  expect(JSON.stringify(previewedRelationship)).not.toContain("sourceSummary");
  expect(JSON.stringify(previewedRelationship)).not.toContain("RAW_SOURCE_QUOTE");
  expect(preview.roleDisplayNames[scope.targetRoleId]).toBe("Preview Target");
  expect(preview.roleDisplayNames[scope.contextRoleId]).toBe("Preview Context");
  expect(serializedPreview).not.toContain("RAW_SOURCE_QUOTE");
  expect(serializedPreview).not.toContain("sourceSummary");
  expect(serializedPreview).not.toContain("examples");
}

// Verifies context roles are not selectable PersonaDocument owners in preview reads.
async function expectContextRoleCannotPreviewPersonaDocument(): Promise<void> {
  const scope = await createSavedPersonaVersion("commit_preview_context_guard_1", "Target-only profile summary.");
  const preview = await profilePreviewRepository.getProfilePreview({
    workspaceId: scope.workspaceId,
    targetRoleId: scope.contextRoleId
  });

  expect(preview.emptyStateReason).toBe("target_not_found");
  expect(preview.selectedTargetRoleId).toBe(scope.contextRoleId);
  expect(preview.targetRoles.map((role) => role.id)).toEqual([scope.targetRoleId]);
  expect(preview.personaDocument).toBeUndefined();
}

// Verifies target roles without active heads produce a no-document empty state.
async function expectTargetWithoutDocumentReturnsEmptyState(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Preview Empty Workspace", ownerId: "user_service_eval" });
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Empty Target",
    profileClass: "target"
  });
  const preview = await profilePreviewRepository.getProfilePreview({ workspaceId: workspace.id, targetRoleId: targetRole.id });

  expect(preview.targetRoles).toHaveLength(1);
  expect(preview.selectedTargetRoleId).toBe(targetRole.id);
  expect(preview.emptyStateReason).toBe("target_has_no_active_persona_document");
  expect(preview.activeCommit).toBeUndefined();
  expect(preview.personaDocument).toBeUndefined();
}

// Verifies explicit historical commit reads stay stable after the active head moves.
async function expectHistoricalCommitPreviewIsStable(): Promise<void> {
  const scope = await createSavedPersonaVersion("commit_preview_history_1", "Historical profile summary.");
  const secondRun = await startPreviewBuild(scope);
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: secondRun.profileBuildRunId,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope, "commit_preview_history_2", "Current profile summary."),
    sourceManifest: { profileBuildRunId: secondRun.profileBuildRunId, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { profileBuildRunId: secondRun.profileBuildRunId, changedSections: ["role_profile"] }
  });

  const activePreview = await profilePreviewRepository.getProfilePreview({ workspaceId: scope.workspaceId, targetRoleId: scope.targetRoleId });
  const historicalPreview = await profilePreviewRepository.getProfilePreview({
    workspaceId: scope.workspaceId,
    targetRoleId: scope.targetRoleId,
    commitId: "commit_preview_history_1"
  });

  expect(activePreview.activeCommit?.personaCommitId).toBe("commit_preview_history_2");
  expect(activePreview.personaDocument?.roleProfile.summary).toBe("Current profile summary.");
  expect(activePreview.versionTimeline?.map((item) => ({ commitNumber: item.commitNumber, isActive: item.isActive, isSelected: item.isSelected }))).toEqual([
    { commitNumber: 2, isActive: true, isSelected: true },
    { commitNumber: 1, isActive: false, isSelected: false }
  ]);
  expect(historicalPreview.activeCommit?.personaCommitId).toBe("commit_preview_history_1");
  expect(historicalPreview.personaDocument?.roleProfile.summary).toBe("Historical profile summary.");
  expect(historicalPreview.versionTimeline?.map((item) => ({ commitNumber: item.commitNumber, isActive: item.isActive, isSelected: item.isSelected }))).toEqual([
    { commitNumber: 2, isActive: true, isSelected: false },
    { commitNumber: 1, isActive: false, isSelected: true }
  ]);
}

// Creates a ready build scope and saves one PersonaDocument version for preview reads.
async function createSavedPersonaVersion(commitId: string, summary: string): Promise<PreviewCommitScope> {
  const scope = await createPreviewBuildScope();
  const run = await startPreviewBuild(scope);
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: run.profileBuildRunId,
    targetRoleId: scope.targetRoleId,
    documentVersion: "persona-document.v10",
    personaDocument: validPersonaDocumentFor(scope, commitId, summary),
    sourceManifest: { profileBuildRunId: run.profileBuildRunId, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { profileBuildRunId: run.profileBuildRunId, changedSections: ["role_profile"] }
  });

  return run;
}

// Creates source, target, context, and speaker bindings ready for profile build.
async function createPreviewBuildScope(): Promise<PreviewBuildScope> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Preview Workspace", ownerId: "user_service_eval" });
  const source = await sourceRepository.persistImportedSource({
    workspaceId: workspace.id,
    sourceKind: "uploaded_conversation",
    filename: "preview.jsonl",
    rawTextHash: "sha256:preview",
    storageUri: `artifact://local/workspaces/${workspace.id}/sources/preview.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: "Speaker A", sampleText: "A sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker B", sampleText: "B sample", messageCount: 1 }
    ],
    messages: [
      {
        sourceMessageId: "m1",
        orderIndex: 0,
        sourceSpeakerLabel: "Speaker A",
        text: "A sample",
        replyTo: [],
        sourceSpan: { lineNumber: 1 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: "m2",
        orderIndex: 1,
        sourceSpeakerLabel: "Speaker B",
        text: "B sample",
        replyTo: [],
        sourceSpan: { lineNumber: 2 },
        parserQuality: "normalized",
        messageType: "human_message"
      }
    ],
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: 2,
      speakerCount: 2,
      warnings: []
    }
  });
  const sourceSpeakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Preview Target",
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Preview Context",
    profileClass: "context"
  });
  for (const draft of [
    { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker A"), request: { decision: "bind_existing_target", roleId: targetRole.id } as const },
    { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker B"), request: { decision: "bind_existing_context", roleId: contextRole.id } as const }
  ]) {
    await roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: draft.sourceSpeakerId,
      request: draft.request
    });
  }
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id
  });

  return {
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    targetRoleId: targetRole.id,
    contextRoleId: contextRole.id
  };
}

// Starts a running profile build for a preview fixture.
async function startPreviewBuild(scope: PreviewBuildScope): Promise<PreviewCommitScope> {
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  return { ...scope, profileBuildRunId: started.run.id };
}

// Builds one PersonaDocument fixture with quote-bearing optional fields for sanitization tests.
function validPersonaDocumentFor(scope: PreviewBuildScope, commitId: string, summary: string) {
  const fact = { factId: "fact_1", statement: "Target prefers practical answers.", sourceSummary: "RAW_SOURCE_QUOTE" };
  const pattern = { patternId: "pattern_1", summary: "Keeps responses concise.", examples: ["RAW_SOURCE_QUOTE"], limits: ["Do not overstate"] };

  return {
    workspaceId: scope.workspaceId,
    targetRoleId: scope.targetRoleId,
    personaCommitId: commitId,
    roleProfile: {
      summary,
      identityFacts: [fact],
      valuesAndMotivations: [pattern],
      preferencesAndBoundaries: [pattern]
    },
    dialogueStyleProfile: {
      summary: "Direct dialogue.",
      tonePatterns: [pattern],
      expressionPatterns: [pattern],
      repairAndBoundaryPatterns: [pattern]
    },
    decisionActionProfile: {
      currentSummary: "Evidence-oriented decisions.",
      records: [
        {
          entryId: "decision_record_1",
          importOrdinal: 1,
          sourceDocumentIds: [scope.sourceDocumentId],
          subject: "Planning",
          summary: "Weighs evidence before deciding.",
          content: "Weighs evidence before committing to a plan."
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: scope.contextRoleId,
        currentSummary: "Target -> context relationship.",
        entries: [
          {
            entryId: `relationship_entry_${scope.contextRoleId}`,
            importOrdinal: 1,
            sourceDocumentIds: [scope.sourceDocumentId],
            summary: "Target -> context relationship.",
            knownFactsAboutCounterpart: [fact],
            interactionPatterns: [pattern],
            relationshipBoundaries: [pattern]
          }
        ]
      }
    ],
    topicMemories: [
      {
        topicKey: "planning",
        normalizedTopic: "Planning",
        currentSummary: "Cares about concrete plans.",
        entries: [
          {
            entryId: "topic_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: [scope.sourceDocumentId],
            summary: "Cares about concrete plans.",
            stanceOrPreference: [pattern],
            ongoingThreads: [pattern]
          }
        ]
      }
    ]
  };
}

// Finds a source speaker id by source-local label.
function findSpeakerId(sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>, label: string): string {
  const speaker = sourceSpeakers.find((item) => item.sourceSpeakerLabel === label);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${label}'.`);
  }

  return speaker.id;
}

test("returns sanitized active five-domain PersonaDocument preview", expectActivePreviewReturnsSanitizedFiveDomainDocument);
test("does not preview PersonaDocument for context roles", expectContextRoleCannotPreviewPersonaDocument);
test("returns empty state for target role without active document", expectTargetWithoutDocumentReturnsEmptyState);
test("reads historical PersonaDocument commit without following active head", expectHistoricalCommitPreviewIsStable);
