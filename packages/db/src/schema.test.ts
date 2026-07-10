// Database foundation tests for PersonaMemory v10 schema, migration, and purge coverage.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { extractCreateTableNames } from "../scripts/check";
import { schemaTableNames } from "./schema";
import { purgeWorkspaceTableNames, workspaceScopedTableNames } from "./purge";

const migrationPath = getMigrationPath();
const migrationSql = readFileSync(migrationPath, "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_test_${randomUUID().replaceAll("-", "_")}`;
const client = new Client({ connectionString: databaseUrl });

// Resolves migration SQL whether tests run from repo root or package root.
function getMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Opens an isolated schema on the real local Postgres service for migration checks.
beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA ${testSchema}`);
  await client.query(`SET search_path TO ${testSchema}`);
  await client.query(migrationSql);
});

// Drops the isolated schema after migration checks finish.
afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await client.end();
});

// Sorts table names for deterministic equality assertions.
function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

// Captures a rejected query without masking successful inserts.
async function expectQueryToReject(sql: string, values: unknown[]): Promise<void> {
  await expect(client.query(sql, values)).rejects.toBeTruthy();
}

// Verifies the Drizzle schema table inventory matches the initial migration SQL.
function expectSchemaAndMigrationParity(): void {
  expect(sorted(extractCreateTableNames(migrationSql))).toEqual(sorted(schemaTableNames));
}

// Verifies workspace purge metadata covers every workspace-scoped product table.
function expectWorkspacePurgeCoverage(): void {
  expect(sorted(purgeWorkspaceTableNames)).toEqual(sorted(workspaceScopedTableNames));
}

// Verifies representative tables, comments, indexes, and constraints exist after migration.
async function expectMigrationToMaterializePostgresState(): Promise<void> {
  const tableResult = await client.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = $1 AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
    [testSchema]
  );
  expect(sorted(tableResult.rows.map((row) => row.table_name))).toEqual(sorted(schemaTableNames));

  const commentResult = await client.query<{ comment_text: string | null }>(
    "SELECT obj_description($1::regclass, 'pg_class') AS comment_text",
    [`${testSchema}.persona_documents`]
  );
  expect(commentResult.rows[0]?.comment_text).toContain("Commit-pinned five-domain profile snapshot");

  const indexResult = await client.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'workspace_roles'`,
    [testSchema]
  );
  expect(indexResult.rows.map((row) => row.indexname)).toContain("workspace_roles_class_idx");

  await client.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [
    "workspace_test",
    "Test Workspace"
  ]);
  await expectQueryToReject(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, profile_class) VALUES ($1, $2, $3, $4)",
    ["role_bad", "workspace_test", "Bad Role", "friend"]
  );
  await client.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, profile_class) VALUES ($1, $2, $3, $4)",
    ["role_target", "workspace_test", "Target Role", "target"]
  );
  await expectQueryToReject(
    "INSERT INTO persona_version_commits (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    ["commit_bad", "workspace_test", "role_target", 1, "restore", "source", "profile"]
  );
}

// Returns the set of column names for a table in the isolated test schema.
async function columnNames(tableName: string): Promise<string[]> {
  const result = await client.query<{ column_name: string }>(
    `SELECT column_name
       FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = $2`,
    [testSchema, tableName]
  );
  return result.rows.map((row) => row.column_name);
}

// Verifies the task 086 lifecycle-guard mirror (lease columns + worker_heartbeats) materializes from 0000.
async function expectLifecycleGuardMirror(): Promise<void> {
  const runColumns = await columnNames("profile_build_runs");
  expect(runColumns).toContain("lease_expires_at");
  expect(runColumns).toContain("lease_owner");

  const heartbeatColumns = sorted(await columnNames("worker_heartbeats"));
  expect(heartbeatColumns).toEqual(sorted(["id", "worker_name", "queues", "last_seen_at", "created_at"]));

  await client.query(
    "INSERT INTO worker_heartbeats (id, worker_name, queues) VALUES ($1, $2, $3::jsonb)",
    ["worker_test", "profile-build-worker", JSON.stringify(["profile-build"])]
  );
  const healthy = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM worker_heartbeats
        WHERE last_seen_at >= now() - ($1::double precision * interval '1 millisecond')
          AND queues ? $2
     ) AS present`,
    [45_000, "profile-build"]
  );
  expect(healthy.rows[0]?.present).toBe(true);
}

test("keeps Drizzle schema and initial migration table names in parity", expectSchemaAndMigrationParity);
test("covers every workspace-scoped table in purge metadata", expectWorkspacePurgeCoverage);
test("applies initial migration to local Postgres with representative constraints", expectMigrationToMaterializePostgresState);
test("mirrors the task 086 lifecycle-guard lease columns and worker_heartbeats table into 0000", expectLifecycleGuardMirror);
