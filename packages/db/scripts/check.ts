// Migration parity checks for PersonaMemory v10 Drizzle/Postgres foundation.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { schemaTableNames } from "../src/schema";

// Resolves migration SQL whether the script is invoked from repo root or package root.
function getMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Extracts table names from CREATE TABLE statements in migration SQL.
export function extractCreateTableNames(sql: string): string[] {
  const tableNames: string[] = [];
  const createTablePattern = /CREATE TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
  let match = createTablePattern.exec(sql);

  while (match !== null) {
    if (match[1] !== undefined) {
      tableNames.push(match[1]);
    }
    match = createTablePattern.exec(sql);
  }

  return tableNames;
}

// Sorts table names for deterministic parity checks.
function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

// Asserts that the Drizzle schema and migration SQL expose the same table set.
export function assertMigrationParity(sql: string): void {
  const migrationTables = sorted(extractCreateTableNames(sql));
  const schemaTables = sorted(schemaTableNames);

  if (JSON.stringify(migrationTables) !== JSON.stringify(schemaTables)) {
    throw new Error(
      `Schema/migration table mismatch.\nSchema: ${schemaTables.join(", ")}\nMigration: ${migrationTables.join(", ")}`
    );
  }
}

// Runs the package-level migration parity check.
export function runCheck(): void {
  const sql = readFileSync(getMigrationPath(), "utf8");
  assertMigrationParity(sql);
  console.log(`db:check parity ok (${schemaTableNames.length} tables)`);
}

if (process.argv[1]?.endsWith("check.ts") === true) {
  runCheck();
}
