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
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Role Registry Workspace", ownerId: "user_service_eval" });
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

// Verifies identity_kind round-trips on create/list and enforces one user_self role per workspace.
async function expectUserSelfIdentityKind(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Identity Kind Workspace", ownerId: "user_service_eval" });
  const selfRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "My Self",
    profileClass: "target",
    identityKind: "user_self"
  });
  const importedRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Imported Friend",
    profileClass: "context"
  });
  const roles = await roleRepository.listWorkspaceRoles(workspace.id);
  const fetchedSelf = roles.find((role) => role.id === selfRole.id);
  const fetchedImported = roles.find((role) => role.id === importedRole.id);

  expect(selfRole.identityKind).toBe("user_self");
  expect(importedRole.identityKind).toBe("imported");
  expect(fetchedSelf?.identityKind).toBe("user_self");
  expect(fetchedImported?.identityKind).toBe("imported");

  // A second user_self in the same workspace collides on the partial unique index.
  await expect(
    roleRepository.createWorkspaceRole({
      workspaceId: workspace.id,
      displayName: "Another Self",
      profileClass: "target",
      identityKind: "user_self"
    })
  ).rejects.toMatchObject({ code: "USER_SELF_ROLE_ALREADY_EXISTS" });

  // A duplicate display name still maps to the existing display-name-taken code, not the self code.
  await expect(
    roleRepository.createWorkspaceRole({
      workspaceId: workspace.id,
      displayName: "My Self",
      profileClass: "context"
    })
  ).rejects.toMatchObject({ code: "DRAFT_DISPLAY_NAME_TAKEN" });

  // A user_self role is scoped per workspace, so another workspace can have its own.
  const otherWorkspace = await workspaceRepository.createWorkspace({ displayName: "Other Self Workspace", ownerId: "user_service_eval" });
  const otherSelf = await roleRepository.createWorkspaceRole({
    workspaceId: otherWorkspace.id,
    displayName: "Other Self",
    profileClass: "target",
    identityKind: "user_self"
  });
  expect(otherSelf.identityKind).toBe("user_self");
}

// Verifies full-source speaker decisions create roles and processed source summaries.
async function expectSourceSpeakerBindingDecisions(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Speaker Binding Workspace", ownerId: "user_service_eval" });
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

  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerA.id,
    request: { decision: "bind_existing_target", roleId: existingTarget.id }
  });
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerB.id,
    request: { decision: "create_new_context", displayName: "Created Context", note: "Created note" }
  });
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerC.id,
    request: { decision: "other" }
  });
  const savedDrafts = await roleRepository.listSourceSpeakerBindingDrafts(workspace.id, source.sourceDocument.id);
  const result = await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id
  });
  const bindings = await roleRepository.listSourceSpeakerBindings(workspace.id, source.sourceDocument.id);
  const summaries = await roleRepository.listSourceBindingSummaries(workspace.id);
  const draftsAfterCommit = await roleRepository.listSourceSpeakerBindingDrafts(workspace.id, source.sourceDocument.id);

  expect(savedDrafts).toHaveLength(3);
  expect(draftsAfterCommit).toHaveLength(0);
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

// Verifies draft validation, incomplete-commit rejection, alias merge, and transactional rollback.
async function expectBindingValidation(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Binding Validation Workspace", ownerId: "user_service_eval" });
  const otherWorkspace = await workspaceRepository.createWorkspace({ displayName: "Other Workspace", ownerId: "user_service_eval" });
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

  // Draft-save validation: wrong class, cross-workspace role, duplicate names, invalid origin.
  await expect(
    roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: speakerA.id,
      request: { decision: "bind_existing_target", roleId: contextRole.id }
    })
  ).rejects.toMatchObject({ code: "BINDING_ROLE_CLASS_MISMATCH" });
  await expect(
    roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: speakerA.id,
      request: { decision: "bind_existing_target", roleId: outsideRole.id }
    })
  ).rejects.toMatchObject({ code: "WORKSPACE_ROLE_NOT_FOUND" });
  await expect(
    roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: speakerA.id,
      request: { decision: "create_new_target", displayName: "Context Role" }
    })
  ).rejects.toMatchObject({ code: "DRAFT_DISPLAY_NAME_TAKEN" });
  await expect(
    roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: speakerB.id,
      request: { decision: "bind_draft_person", originSourceSpeakerId: speakerA.id }
    })
  ).rejects.toMatchObject({ code: "DRAFT_ORIGIN_INVALID" });

  // Incomplete drafts block the commit.
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerA.id,
    request: { decision: "create_new_target", displayName: "Alias Person" }
  });
  await expect(
    roleRepository.commitSourceSpeakerBindings({ workspaceId: workspace.id, sourceDocumentId: source.sourceDocument.id })
  ).rejects.toMatchObject({ code: "BINDING_DECISION_INVALID" });

  // A second create_new draft may not reuse a sibling draft's name; binding to the draft person is the supported path.
  await expect(
    roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: speakerB.id,
      request: { decision: "create_new_target", displayName: "Alias Person" }
    })
  ).rejects.toMatchObject({ code: "DRAFT_DISPLAY_NAME_TAKEN" });
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerB.id,
    request: { decision: "bind_draft_person", originSourceSpeakerId: speakerA.id }
  });

  // Alias merge: one created role, both speakers bound to it.
  const result = await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id
  });
  const aliasRoles = result.workspaceRoles.filter((role) => role.displayName === "Alias Person");
  const aliasRoleId = aliasRoles[0]?.id;
  expect(aliasRoleId).toBeDefined();
  expect(result.bindings).toContainEqual(
    expect.objectContaining({ sourceSpeakerId: speakerA.id, action: "create_new_target", workspaceRoleId: aliasRoleId })
  );
  expect(result.bindings).toContainEqual(
    expect.objectContaining({ sourceSpeakerId: speakerB.id, action: "bind_existing_target", workspaceRoleId: aliasRoleId })
  );
  const aliasRoleCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workspace_roles WHERE workspace_id = $1 AND display_name = $2",
    [workspace.id, "Alias Person"]
  );
  expect(aliasRoleCount.rows[0]?.count).toBe(1);

  // Transactional rollback: a commit failing on a dangling existing-role draft leaks no created roles.
  const rollbackSource = await persistBindingSource(workspace.id, "rollback.jsonl", ["Speaker C", "Speaker D"]);
  const rollbackSpeakers = await roleRepository.listSourceSpeakers(workspace.id, rollbackSource.sourceDocument.id);
  const speakerC = findSpeaker(rollbackSpeakers, "Speaker C");
  const speakerD = findSpeaker(rollbackSpeakers, "Speaker D");
  const doomedRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Doomed Target",
    profileClass: "target"
  });
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: rollbackSource.sourceDocument.id,
    sourceSpeakerId: speakerC.id,
    request: { decision: "bind_existing_target", roleId: doomedRole.id }
  });
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: rollbackSource.sourceDocument.id,
    sourceSpeakerId: speakerD.id,
    request: { decision: "create_new_target", displayName: "Should Roll Back" }
  });
  await pool.query("DELETE FROM workspace_roles WHERE id = $1", [doomedRole.id]);
  await expect(
    roleRepository.commitSourceSpeakerBindings({ workspaceId: workspace.id, sourceDocumentId: rollbackSource.sourceDocument.id })
  ).rejects.toMatchObject({ code: "BINDING_EXISTING_ROLE_REQUIRED" });

  const rollbackBindings = await roleRepository.listSourceSpeakerBindings(workspace.id, rollbackSource.sourceDocument.id);
  const leakedRole = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM workspace_roles WHERE display_name = $1", [
    "Should Roll Back"
  ]);

  expect(rollbackBindings).toHaveLength(0);
  expect(leakedRole.rows[0]?.count).toBe(0);
}

// Verifies pending unbound sources can be deleted while processed sources remain as history.
async function expectPendingSourceDelete(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Source Delete Workspace", ownerId: "user_service_eval" });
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
  await roleRepository.saveSpeakerBindingDraft({
    workspaceId: workspace.id,
    sourceDocumentId: processedSource.sourceDocument.id,
    sourceSpeakerId: speaker.id,
    request: { decision: "other" }
  });
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: processedSource.sourceDocument.id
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
test("round-trips identity kind and enforces one user_self per workspace", expectUserSelfIdentityKind);
test("commits source speaker binding decisions", expectSourceSpeakerBindingDecisions);
test("rejects invalid binding decisions transactionally", expectBindingValidation);
test("deletes only pending unbound sources", expectPendingSourceDelete);

void RoleRepositoryError;
