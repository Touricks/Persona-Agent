// User repository tests for account creation, credential lookup, and email uniqueness.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { UserRepository, UserRepositoryError } from "./user-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_user_repository_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const userRepository = new UserRepository(pool);

// Opens an isolated schema for UserRepository integration tests.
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

test("creates a user and reads it back without exposing the password hash", async () => {
  const user = await userRepository.createUser({ email: "reader@example.com", passwordHash: "hashed-value" });
  const fetched = await userRepository.getUserById(user.id);

  expect(user).toMatchObject({ email: "reader@example.com" });
  expect(fetched).toMatchObject({ id: user.id, email: "reader@example.com" });
  expect(fetched).not.toHaveProperty("passwordHash");
});

test("reads the credential record used for login verification", async () => {
  const user = await userRepository.createUser({ email: "login@example.com", passwordHash: "hashed-login-value" });
  const credential = await userRepository.getUserCredentialByEmail("login@example.com");

  expect(credential).toMatchObject({ id: user.id, email: "login@example.com", passwordHash: "hashed-login-value" });
});

test("returns undefined for an unknown email or user id", async () => {
  expect(await userRepository.getUserCredentialByEmail("missing@example.com")).toBeUndefined();
  expect(await userRepository.getUserById("user_missing")).toBeUndefined();
});

test("rejects a duplicate email registration with a typed repository error", async () => {
  await userRepository.createUser({ email: "duplicate@example.com", passwordHash: "hash-one" });

  await expect(userRepository.createUser({ email: "duplicate@example.com", passwordHash: "hash-two" })).rejects.toThrow(
    UserRepositoryError
  );
});
