// Source import repository tests for workspace creation and transactional source persistence.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { SourceImportRepository } from "./source-import-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_import_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new SourceImportRepository(pool);

// Opens an isolated schema for repository integration tests.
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

// Verifies workspace create/read through repository mapping.
async function expectWorkspaceCreateAndRead(): Promise<void> {
  const workspace = await repository.createWorkspace({ displayName: "Task 8 Repository Workspace" });
  const found = await repository.getWorkspaceById(workspace.id);

  expect(workspace.displayName).toBe("Task 8 Repository Workspace");
  expect(found).toMatchObject({ id: workspace.id, displayName: workspace.displayName });
}

// Verifies source import rows are persisted in a single durable transaction.
async function expectSourceImportTransactionToPersistRows(): Promise<void> {
  const workspace = await repository.createWorkspace({ displayName: "Task 8 Source Workspace" });
  const result = await repository.persistImportedSource({
    workspaceId: workspace.id,
    sourceKind: "uploaded_conversation",
    filename: "source.jsonl",
    rawTextHash: "sha256:repository-test",
    storageUri: `artifact://local/workspaces/${workspace.id}/sources/source.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl", byteLength: 84 },
    speakers: [
      {
        sourceSpeakerLabel: "Interviewer",
        sampleText: "Question",
        messageCount: 1
      },
      {
        sourceSpeakerLabel: "Candidate",
        sampleText: "Answer",
        messageCount: 1
      }
    ],
    messages: [
      {
        sourceMessageId: "m1",
        orderIndex: 0,
        sourceSpeakerLabel: "Interviewer",
        text: "Question",
        replyTo: [],
        sourceSpan: { lineNumber: 1 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: "m2",
        orderIndex: 1,
        sourceSpeakerLabel: "Candidate",
        text: "Answer",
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

  const counts = await repository.countSourceRows(result.sourceDocument.id);

  expect(result.sourceDocument).toMatchObject({
    workspaceId: workspace.id,
    filename: "source.jsonl",
    parseStatus: "parsed",
    lifecycleStatus: "staged"
  });
  expect(result.speakers).toHaveLength(2);
  expect(result.canonicalMessageCount).toBe(2);
  expect(result.importQuality.report).toMatchObject({ messageCount: 2, speakerCount: 2 });
  expect(counts).toEqual({
    sourceDocuments: 1,
    sourceSpeakers: 2,
    canonicalMessages: 2,
    importQualityReports: 1
  });
}

test("creates and reads workspaces", expectWorkspaceCreateAndRead);
test("persists imported source rows transactionally", expectSourceImportTransactionToPersistRows);
