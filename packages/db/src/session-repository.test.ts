// Session repository tests for session creation, expiry, sliding renewal, and logout deletion.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { SessionRepository, sessionDurationMs } from "./session-repository";
import { UserRepository } from "./user-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_session_repository_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const sessionRepository = new SessionRepository(pool);
const userRepository = new UserRepository(pool);

// Opens an isolated schema for SessionRepository integration tests.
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

test("creates and reads back a valid session for its owning user", async () => {
  const user = await userRepository.createUser({ email: "session-owner@example.com", passwordHash: "hash" });
  const expiresAt = new Date(Date.now() + sessionDurationMs);
  await sessionRepository.createSession({ sessionId: "session_valid", userId: user.id, expiresAt });

  const session = await sessionRepository.getValidSession("session_valid");

  expect(session).toMatchObject({ id: "session_valid", userId: user.id });
});

test("treats an expired session as absent", async () => {
  const user = await userRepository.createUser({ email: "expired-owner@example.com", passwordHash: "hash" });
  await sessionRepository.createSession({ sessionId: "session_expired", userId: user.id, expiresAt: new Date(Date.now() - 1000) });

  expect(await sessionRepository.getValidSession("session_expired")).toBeUndefined();
});

test("slides the expiry forward when a session is past the renewal threshold", async () => {
  const user = await userRepository.createUser({ email: "renewal-owner@example.com", passwordHash: "hash" });
  const nearExpiry = new Date(Date.now() + 1000);
  await sessionRepository.createSession({ sessionId: "session_renew", userId: user.id, expiresAt: nearExpiry });

  const renewed = await sessionRepository.getValidSession("session_renew");

  expect(renewed?.expiresAt.getTime()).toBeGreaterThan(nearExpiry.getTime());
});

test("deletes a session on logout so it no longer resolves", async () => {
  const user = await userRepository.createUser({ email: "logout-owner@example.com", passwordHash: "hash" });
  await sessionRepository.createSession({ sessionId: "session_logout", userId: user.id, expiresAt: new Date(Date.now() + sessionDurationMs) });

  await sessionRepository.deleteSession("session_logout");

  expect(await sessionRepository.getValidSession("session_logout")).toBeUndefined();
});
