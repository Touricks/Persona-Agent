// Fastify API foundation tests for system routes, Zod parsing, errors, and OpenAPI export.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client, Pool } from "pg";
import { expect, test } from "vitest";
import { LocalArtifactStore } from "@persona-memory/object-store";
import { SourceImportRepository } from "@persona-memory/db";
import { createApiApp, type CreateApiAppOptions } from "./app";
import { redactApiErrorMessage } from "./errors";
import { SourceImportService } from "./source-import-service";

interface SourceImportApiFixture {
  app: Awaited<ReturnType<typeof createApiApp>>;
  pool: Pool;
  bootstrapClient: Client;
  repository: SourceImportRepository;
  artifactStore: LocalArtifactStore;
  artifactRoot: string;
  testSchema: string;
}

// Creates and closes an API app around an injection assertion.
async function withApiApp(
  assertion: (app: Awaited<ReturnType<typeof createApiApp>>) => Promise<void>,
  options: CreateApiAppOptions = {}
): Promise<void> {
  const app = await createApiApp(options);
  try {
    await assertion(app);
  } finally {
    await app.close();
  }
}

// Creates a source-import-capable API app with isolated DB schema and local artifacts.
async function createSourceImportApiFixture(): Promise<SourceImportApiFixture> {
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
  const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
  const testSchema = `persona_api_${randomUUID().replaceAll("-", "_")}`;
  const bootstrapClient = new Client({ connectionString: databaseUrl });
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);

  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
  const repository = new SourceImportRepository(pool);
  const artifactRoot = await mkdtemp(join(tmpdir(), "persona-api-artifacts-"));
  const artifactStore = new LocalArtifactStore({ rootDir: artifactRoot });
  const sourceImportService = new SourceImportService({ repository, artifactStore });
  const app = await createApiApp({ sourceImportService });

  return { app, pool, bootstrapClient, repository, artifactStore, artifactRoot, testSchema };
}

// Creates and cleans up a source-import-capable API fixture around an assertion.
async function withSourceImportApi(assertion: (fixture: SourceImportApiFixture) => Promise<void>): Promise<void> {
  const fixture = await createSourceImportApiFixture();
  try {
    await assertion(fixture);
  } finally {
    await fixture.app.close();
    await fixture.pool.end();
    await fixture.bootstrapClient.query(`DROP SCHEMA IF EXISTS ${fixture.testSchema} CASCADE`);
    await fixture.bootstrapClient.end();
    await rm(fixture.artifactRoot, { recursive: true, force: true });
  }
}

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const candidates = [
    join(process.cwd(), "migrations/0000_persona_memory_v10.sql"),
    join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql"),
    join(process.cwd(), "../../packages/db/migrations/0000_persona_memory_v10.sql"),
    fileURLToPath(new URL("../../../packages/db/migrations/0000_persona_memory_v10.sql", import.meta.url))
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[candidates.length - 1] ?? "packages/db/migrations/0000_persona_memory_v10.sql";
}

// Reads the repository-owned Feishu transcript fixture.
function readReferenceFeishuTranscript(): string {
  return readFileSync(fileURLToPath(new URL("../../../docs/reference/input_example/feishu_input.txt", import.meta.url)), "utf8");
}

test("system health route returns typed JSON", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/health?verbose=false" });
    const body = response.json() as { status: string; service: string; verbose: boolean };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("persona-memory-api");
    expect(body.verbose).toBe(false);
  });
});

test("system readiness route returns foundation readiness checks", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/ready" });
    const body = response.json() as { status: string; checks: Array<{ name: string; status: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ready");
    expect(body.checks.map((check) => check.name)).toContain("fastify");
  });
});

test("invalid Zod-parsed query returns typed validation error envelope", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/health?verbose=yes" });
    const body = response.json() as { error: { code: string; issues: unknown[] } };

    expect(response.statusCode).toBe(400);
    expect(body.error.code).toBe("API_VALIDATION_ERROR");
    expect(body.error.issues.length).toBeGreaterThan(0);
  });
});

test("OpenAPI export contains registered system routes and no test route", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/openapi.json" });
    const document = response.json() as { openapi: string; paths: Record<string, unknown> };

    expect(response.statusCode).toBe(200);
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(document.paths)).toContain("/api/system/health");
    expect(Object.keys(document.paths)).toContain("/api/workspaces");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/sources");
    expect(Object.keys(document.paths)).not.toContain("/test");
  });
});

test("workspace route creates a durable workspace", async () => {
  await withSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "API Workspace" }
    });
    const body = response.json() as { workspace: { id: string; displayName: string } };
    const stored = await fixture.repository.getWorkspaceById(body.workspace.id);

    expect(response.statusCode).toBe(201);
    expect(body.workspace.displayName).toBe("API Workspace");
    expect(stored).toMatchObject({ id: body.workspace.id, displayName: "API Workspace" });
  });
});

test("source import route persists Feishu transcript rows and raw artifact", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Feishu Import Workspace" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };

    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "feishu_input.txt",
        rawText: readReferenceFeishuTranscript()
      }
    });
    const importBody = importResponse.json() as {
      sourceDocument: { id: string; parseStatus: string; lifecycleStatus: string };
      speakerCount: number;
      canonicalMessageCount: number;
      storageUri: string;
      importQuality: { report: { status: string; messageCount: number; speakerCount: number } };
    };
    const counts = await fixture.repository.countSourceRows(importBody.sourceDocument.id);
    const artifact = await fixture.artifactStore.get(storageKeyFromLocalUri(importBody.storageUri));
    const artifactText = new TextDecoder().decode(artifact.body);

    expect(importResponse.statusCode).toBe(201);
    expect(importBody.sourceDocument).toMatchObject({ parseStatus: "parsed", lifecycleStatus: "staged" });
    expect(importBody.speakerCount).toBe(3);
    expect(importBody.canonicalMessageCount).toBeGreaterThan(40);
    expect(importBody.importQuality.report).toMatchObject({
      status: "parsed",
      messageCount: importBody.canonicalMessageCount,
      speakerCount: 3
    });
    expect(counts).toEqual({
      sourceDocuments: 1,
      sourceSpeakers: 3,
      canonicalMessages: importBody.canonicalMessageCount,
      importQualityReports: 1
    });
    expect(artifactText).toContain("文字记录");
  });
});

test("source import route rejects malformed canonical JSONL without source rows", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Rejected Import Workspace" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };

    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "canonical_jsonl",
        filename: "bad.jsonl",
        rawText: JSON.stringify({ speaker: "Candidate" })
      }
    });
    const body = importResponse.json() as { error: { code: string } };
    const sourceCount = await countAllSourceDocuments(fixture.pool);

    expect(importResponse.statusCode).toBe(400);
    expect(body.error.code).toBe("SOURCE_IMPORT_PARSE_ERROR");
    expect(sourceCount).toBe(0);
  });
});

test("API error redaction removes secret-bearing connection details", () => {
  const redacted = redactApiErrorMessage(
    "DATABASE_URL=postgres://user:password@localhost/db TEXT_API_KEY=secret REDIS_URL=redis://:secret@localhost:6380"
  );

  expect(redacted).not.toContain("password");
  expect(redacted).not.toContain("secret");
  expect(redacted).toContain("DATABASE_URL=[redacted]");
});

// Converts a local artifact URI back to the adapter storage key.
function storageKeyFromLocalUri(storageUri: string): string {
  const prefix = "artifact://local/";
  if (!storageUri.startsWith(prefix)) {
    throw new Error(`Unexpected local artifact URI: ${storageUri}`);
  }

  return storageUri.slice(prefix.length);
}

// Counts all source documents visible to the fixture pool.
async function countAllSourceDocuments(pool: Pool): Promise<number> {
  const result = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM source_documents");
  return result.rows[0]?.count ?? 0;
}
