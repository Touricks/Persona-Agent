// SQL migration runner for the PersonaMemory v10 local PostgreSQL database.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";

// Resolves the migrations directory from either repo root or package root.
function getMigrationsDir(): string {
  const packageRootPath = join(process.cwd(), "migrations");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations");
}

// Returns the active database URL without printing any secret material.
function getDatabaseUrl(): string {
  return process.env.DATABASE_URL ?? defaultDatabaseUrl;
}

// Reads SQL migration filenames in deterministic order.
function listMigrationFiles(): string[] {
  const migrationsDir = getMigrationsDir();
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

// Ensures the migration journal table exists before applying migrations.
async function ensureMigrationTable(client: Client): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS persona_schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

// Applies one migration file when it has not been recorded in the journal table.
async function applyMigrationFile(client: Client, file: string): Promise<boolean> {
  const alreadyApplied = await client.query<{ id: string }>(
    "SELECT id FROM persona_schema_migrations WHERE id = $1",
    [file]
  );

  if (alreadyApplied.rowCount !== 0) {
    return false;
  }

  const sql = readFileSync(join(getMigrationsDir(), file), "utf8");
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("INSERT INTO persona_schema_migrations (id) VALUES ($1)", [file]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

// Applies all pending SQL migrations to DATABASE_URL.
export async function runMigrations(): Promise<void> {
  const client = new Client({ connectionString: getDatabaseUrl() });
  await client.connect();

  try {
    await ensureMigrationTable(client);
    const migrationFiles = listMigrationFiles();
    let appliedCount = 0;

    for (const file of migrationFiles) {
      if (await applyMigrationFile(client, file)) {
        appliedCount += 1;
      }
    }

    console.log(`db:migrate complete (${appliedCount} applied, ${migrationFiles.length} total)`);
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts") === true) {
  await runMigrations();
}
