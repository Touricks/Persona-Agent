// Role repository tests for workspace role registry and source speaker bindings.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { SourceSpeaker } from "@persona-memory/contracts";
import { RoleRepository, RoleRepositoryError } from "./role-repository";
import { SourceImportRepository, type PersistImportedSourceResult } from "./source-import-repository";
import { WorkspaceRepository } from "./workspace-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_role_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const sourceRepository = new SourceImportRepository(pool);
const roleRepository = new RoleRepository(pool);
const workspaceRepository = new WorkspaceRepository(pool);

// Opens an isolated schema for role repository integration tests.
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

// Verifies workspace role creation, listing, note updates, and legacy other exclusion.
async function expectWorkspaceRoleManagement(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Role Registry Workspace" });
  const role = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Candidate",
    note: "Initial note",
    profileClass: "target"
  });
  await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Context Person",
    note: "Context note",
    profileClass: "context"
  });
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, note, profile_class) VALUES ($1, $2, $3, $4, 'other')",
    ["role_legacy_other", workspace.id, "Legacy Other", "Should stay hidden"]
  );

  const roles = await roleRepository.listWorkspaceRoles(workspace.id);
  const updated = await roleRepository.updateWorkspaceRole({
    workspaceId: workspace.id,
    roleId: role.id,
    displayName: "Updated Candidate",
    note: "Updated note"
  });

  expect(role).toMatchObject({ displayName: "Candidate", note: "Initial note", profileClass: "target" });
  expect(roles.map((item) => item.profileClass).sort()).toEqual(["context", "target"]);
  expect(roles.map((item) => item.displayName)).not.toContain("Legacy Other");
  expect(updated).toMatchObject({ id: role.id, displayName: "Updated Candidate", note: "Updated note", profileClass: "target" });
}

// Verifies full-source speaker decisions create roles and processed source summaries.
async function expectSourceSpeakerBindingDecisions(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Speaker Binding Workspace" });
  const source = await persistBindingSource(workspace.id, "binding.jsonl", ["Speaker A", "Speaker B", "Speaker C"]);
  const sourceSpeakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const existingTarget = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Existing Target",
    profileClass: "target"
  });
  const speakerA = findSpeaker(sourceSpeakers, "Speaker A");
  const speakerB = findSpeaker(sourceSpeakers, "Speaker B");
  const speakerC = findSpeaker(sourceSpeakers, "Speaker C");

  const result = await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    decisions: [
      { sourceSpeakerId: speakerA.id, decision: "bind_existing_target", roleId: existingTarget.id },
      { sourceSpeakerId: speakerB.id, decision: "create_new_context", displayName: "Created Context", note: "Created note" },
      { sourceSpeakerId: speakerC.id, decision: "other" }
    ]
  });
  const bindings = await roleRepository.listSourceSpeakerBindings(workspace.id, source.sourceDocument.id);
  const summaries = await roleRepository.listSourceBindingSummaries(workspace.id);

  expect(result.bindings).toHaveLength(3);
  expect(result.workspaceRoles).toContainEqual(expect.objectContaining({ displayName: "Created Context", note: "Created note", profileClass: "context" }));
  expect(result.rawArtifactToDiscard).toMatchObject({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    storageKey: `workspaces/${workspace.id}/sources/binding.jsonl`
  });
  expect(bindings).toContainEqual(expect.objectContaining({ sourceSpeakerId: speakerA.id, action: "bind_existing_target", workspaceRoleId: existingTarget.id }));
  expect(bindings).toContainEqual(expect.objectContaining({ sourceSpeakerId: speakerB.id, action: "create_new_context" }));
  expect(bindings).toContainEqual(expect.objectContaining({ sourceSpeakerId: speakerC.id, action: "other" }));
  expect(bindings.find((binding) => binding.sourceSpeakerId === speakerC.id)).not.toHaveProperty("workspaceRoleId");
  expect(summaries[0]).toMatchObject({
    sourceDocumentId: source.sourceDocument.id,
    filename: "binding.jsonl",
    bindingStatus: "processed",
    canDelete: false,
    speakerCount: 3,
    confirmedBindingCount: 3,
    canonicalMessageCount: 3
  });

  await roleRepository.clearSourceRawArtifactReference(workspace.id, source.sourceDocument.id);
  const rawPointer = await pool.query<{ storageUri: string | null; hasStorageKey: boolean }>(
    `SELECT storage_uri AS "storageUri", source_manifest ? 'storageKey' AS "hasStorageKey"
       FROM source_documents
      WHERE id = $1`,
    [source.sourceDocument.id]
  );
  expect(rawPointer.rows[0]).toMatchObject({ storageUri: null, hasStorageKey: false });
}

// Verifies decision validation rejects incomplete, duplicate, wrong-class, and cross-workspace bindings transactionally.
async function expectBindingValidation(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Binding Validation Workspace" });
  const otherWorkspace = await workspaceRepository.createWorkspace({ displayName: "Other Workspace" });
  const source = await persistBindingSource(workspace.id, "validation.jsonl", ["Speaker A", "Speaker B"]);
  const sourceSpeakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const speakerA = findSpeaker(sourceSpeakers, "Speaker A");
  const speakerB = findSpeaker(sourceSpeakers, "Speaker B");
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Context Role",
    profileClass: "context"
  });
  const outsideRole = await roleRepository.createWorkspaceRole({
    workspaceId: otherWorkspace.id,
    displayName: "Outside Target",
    profileClass: "target"
  });

  await expect(
    roleRepository.commitSourceSpeakerBindings({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      decisions: [{ sourceSpeakerId: speakerA.id, decision: "other" }]
    })
  ).rejects.toMatchObject({ code: "BINDING_DECISION_INVALID" });
  await expect(
    roleRepository.commitSourceSpeakerBindings({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      decisions: [
        { sourceSpeakerId: speakerA.id, decision: "other" },
        { sourceSpeakerId: speakerA.id, decision: "other" }
      ]
    })
  ).rejects.toMatchObject({ code: "BINDING_DECISION_INVALID" });
  await expect(
    roleRepository.commitSourceSpeakerBindings({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      decisions: [
        { sourceSpeakerId: speakerA.id, decision: "bind_existing_target", roleId: contextRole.id },
        { sourceSpeakerId: speakerB.id, decision: "other" }
      ]
    })
  ).rejects.toMatchObject({ code: "BINDING_ROLE_CLASS_MISMATCH" });
  await expect(
    roleRepository.commitSourceSpeakerBindings({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      decisions: [
        { sourceSpeakerId: speakerA.id, decision: "bind_existing_target", roleId: outsideRole.id },
        { sourceSpeakerId: speakerB.id, decision: "create_new_target", displayName: "Should Roll Back" }
      ]
    })
  ).rejects.toMatchObject({ code: "WORKSPACE_ROLE_NOT_FOUND" });

  const bindings = await roleRepository.listSourceSpeakerBindings(workspace.id, source.sourceDocument.id);
  const leakedRole = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM workspace_roles WHERE display_name = $1", [
    "Should Roll Back"
  ]);

  expect(bindings).toHaveLength(0);
  expect(leakedRole.rows[0]?.count).toBe(0);
}

// Verifies pending unbound sources can be deleted while processed sources remain as history.
async function expectPendingSourceDelete(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Source Delete Workspace" });
  const pendingSource = await persistBindingSource(workspace.id, "pending-delete.jsonl", ["Speaker A"]);
  const pendingTarget = await roleRepository.getPendingSourceDeletionTarget(workspace.id, pendingSource.sourceDocument.id);

  expect(pendingTarget).toMatchObject({
    sourceDocumentId: pendingSource.sourceDocument.id,
    rawArtifact: {
      storageKey: `workspaces/${workspace.id}/sources/pending-delete.jsonl`
    }
  });
  await roleRepository.deletePendingSource(workspace.id, pendingSource.sourceDocument.id);

  const deletedCount = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM source_documents WHERE id = $1", [
    pendingSource.sourceDocument.id
  ]);
  expect(deletedCount.rows[0]?.count).toBe(0);

  const processedSource = await persistBindingSource(workspace.id, "processed-history.jsonl", ["Speaker A"]);
  const [speaker] = await roleRepository.listSourceSpeakers(workspace.id, processedSource.sourceDocument.id);
  if (speaker === undefined) {
    throw new Error("Missing processed test speaker.");
  }
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: processedSource.sourceDocument.id,
    decisions: [{ sourceSpeakerId: speaker.id, decision: "other" }]
  });

  await expect(roleRepository.getPendingSourceDeletionTarget(workspace.id, processedSource.sourceDocument.id)).rejects.toMatchObject({
    code: "SOURCE_DELETE_NOT_ALLOWED"
  });
  expect(await roleRepository.listSourceBindingSummaries(workspace.id)).toContainEqual(
    expect.objectContaining({ sourceDocumentId: processedSource.sourceDocument.id, bindingStatus: "processed" })
  );
}

// Persists a compact source with one canonical message per speaker.
async function persistBindingSource(
  workspaceId: string,
  filename: string,
  sourceSpeakerLabels: string[]
): Promise<PersistImportedSourceResult> {
  return sourceRepository.persistImportedSource({
    workspaceId,
    sourceKind: "uploaded_conversation",
    filename,
    rawTextHash: `sha256:${filename}`,
    storageUri: `artifact://local/workspaces/${workspaceId}/sources/${filename}`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl", storageKey: `workspaces/${workspaceId}/sources/${filename}` },
    speakers: sourceSpeakerLabels.map((sourceSpeakerLabel) => ({
      sourceSpeakerLabel,
      sampleText: `${sourceSpeakerLabel} sample`,
      messageCount: 1
    })),
    messages: sourceSpeakerLabels.map((sourceSpeakerLabel, index) => ({
      sourceMessageId: `m${index + 1}`,
      orderIndex: index,
      sourceSpeakerLabel,
      text: `${sourceSpeakerLabel} sample`,
      replyTo: [],
      sourceSpan: { lineNumber: index + 1 },
      parserQuality: "normalized",
      messageType: "human_message"
    })),
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: sourceSpeakerLabels.length,
      speakerCount: sourceSpeakerLabels.length,
      warnings: []
    }
  });
}

// Finds a source speaker by label for deterministic assertions.
function findSpeaker(sourceSpeakers: SourceSpeaker[], sourceSpeakerLabel: string): SourceSpeaker {
  const speaker = sourceSpeakers.find((item) => item.sourceSpeakerLabel === sourceSpeakerLabel);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${sourceSpeakerLabel}'.`);
  }

  return speaker;
}

test("manages workspace roles", expectWorkspaceRoleManagement);
test("commits source speaker binding decisions", expectSourceSpeakerBindingDecisions);
test("rejects invalid binding decisions transactionally", expectBindingValidation);
test("deletes only pending unbound sources", expectPendingSourceDelete);

void RoleRepositoryError;
