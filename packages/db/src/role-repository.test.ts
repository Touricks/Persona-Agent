// Role repository tests for workspace role registry and source speaker bindings.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { RoleRepository } from "./role-repository";
import { SourceImportRepository } from "./source-import-repository";
import { WorkspaceRepository } from "./workspace-repository";
import type { SourceSpeaker } from "@persona-memory/contracts";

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

// Verifies workspace role creation, listing, and profile class updates.
async function expectWorkspaceRoleManagement(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Role Registry Workspace" });
  const role = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Candidate",
    aliases: ["Speaker 1"],
    profileClass: "target"
  });
  const roles = await roleRepository.listWorkspaceRoles(workspace.id);
  const updated = await roleRepository.updateWorkspaceRole({
    workspaceId: workspace.id,
    roleId: role.id,
    aliases: ["Candidate", "Speaker 1"],
    profileClass: "context"
  });

  expect(role).toMatchObject({ displayName: "Candidate", profileClass: "target" });
  expect(roles.map((item) => item.id)).toContain(role.id);
  expect(updated).toMatchObject({ id: role.id, profileClass: "context", aliases: ["Candidate", "Speaker 1"] });
}

// Verifies source-level binding actions over imported source speakers.
async function expectSourceSpeakerBindingActions(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Speaker Binding Workspace" });
  const source = await sourceRepository.persistImportedSource({
    workspaceId: workspace.id,
    sourceKind: "uploaded_conversation",
    filename: "binding.jsonl",
    rawTextHash: "sha256:role-binding",
    storageUri: `artifact://local/workspaces/${workspace.id}/sources/binding.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: "Speaker A", sampleText: "A sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker B", sampleText: "B sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker C", sampleText: "C sample", messageCount: 1 }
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
      },
      {
        sourceMessageId: "m3",
        orderIndex: 2,
        sourceSpeakerLabel: "Speaker C",
        text: "C sample",
        replyTo: [],
        sourceSpan: { lineNumber: 3 },
        parserQuality: "normalized",
        messageType: "human_message"
      }
    ],
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: 3,
      speakerCount: 3,
      warnings: []
    }
  });
  const sourceSpeakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const existingRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Existing Role",
    aliases: [],
    profileClass: "target"
  });
  const speakerA = findSpeaker(sourceSpeakers, "Speaker A");
  const speakerB = findSpeaker(sourceSpeakers, "Speaker B");
  const speakerC = findSpeaker(sourceSpeakers, "Speaker C");

  const existingBinding = await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerA.id,
    action: "bind_existing",
    workspaceRoleId: existingRole.id
  });
  const unknownBinding = await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerA.id,
    action: "unknown"
  });
  const createdBinding = await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerB.id,
    action: "create_new",
    newRole: {
      displayName: "Created Role",
      aliases: ["Speaker B"],
      profileClass: "context"
    }
  });
  const ignoredBinding = await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: speakerC.id,
    action: "ignore"
  });
  const bindings = await roleRepository.listSourceSpeakerBindings(workspace.id, source.sourceDocument.id);
  const summaries = await roleRepository.listSourceBindingSummaries(workspace.id);

  expect(sourceSpeakers).toHaveLength(3);
  expect(existingBinding.binding).toMatchObject({
    sourceSpeakerId: speakerA.id,
    workspaceRoleId: existingRole.id,
    action: "bind_existing",
    status: "confirmed"
  });
  expect(unknownBinding.binding).toMatchObject({
    id: existingBinding.binding.id,
    sourceSpeakerId: speakerA.id,
    action: "unknown",
    status: "confirmed"
  });
  expect(unknownBinding.binding).not.toHaveProperty("workspaceRoleId");
  expect(createdBinding.workspaceRole).toMatchObject({ displayName: "Created Role", profileClass: "context" });
  expect(createdBinding.binding).toMatchObject({ action: "create_new", workspaceRoleId: createdBinding.workspaceRole?.id });
  expect(ignoredBinding.binding).toMatchObject({ action: "ignore", sourceSpeakerId: speakerC.id });
  expect(ignoredBinding.binding).not.toHaveProperty("workspaceRoleId");
  expect(bindings.filter((binding) => binding.status === "confirmed")).toHaveLength(3);
  expect(summaries[0]).toMatchObject({
    sourceDocumentId: source.sourceDocument.id,
    filename: "binding.jsonl",
    speakerCount: 3,
    confirmedBindingCount: 3,
    canonicalMessageCount: 3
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
test("confirms source speaker binding actions", expectSourceSpeakerBindingActions);
