// Persona Chat model-call reference repository tests (087-A) on the real local Postgres service.
// Covers insert + list-by-scope ordering, single-id workspace scope, optional-field null omission, and
// id idempotency. The FK parent chain (workspace -> role -> agent -> session -> user message) is seeded
// with raw SQL so the reference rows satisfy their cascade constraints.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { PersonaChatModelCallRepository } from "./persona-chat-model-call-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_model_call_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new PersonaChatModelCallRepository(pool);

const workspaceId = "workspace_model_call";
const otherWorkspaceId = "workspace_model_call_other";
const sessionId = "session_model_call";
const userMessageId = "message_model_call_user";

// Opens an isolated schema on the real local Postgres service and applies the 0000 bootstrap.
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

// Reseeds the FK parent chain and clears reference rows so each case starts clean.
beforeEach(async () => {
  await pool.query("DELETE FROM persona_chat_model_call_refs");
  await pool.query("DELETE FROM persona_chat_messages");
  await pool.query("DELETE FROM persona_chat_sessions");
  await pool.query("DELETE FROM persona_agents");
  await pool.query("DELETE FROM workspace_roles");
  await pool.query("DELETE FROM workspaces");
  await seedChatScope();
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Seeds two workspaces and one chat session + user message so reference rows have valid FKs.
async function seedChatScope(): Promise<void> {
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2), ($3, $4)", [
    workspaceId,
    "Model Call WS",
    otherWorkspaceId,
    "Other WS"
  ]);
  await pool.query("INSERT INTO workspace_roles (id, workspace_id, display_name, profile_class) VALUES ($1, $2, $3, 'target')", [
    "role_model_call",
    workspaceId,
    "Target"
  ]);
  await pool.query("INSERT INTO persona_agents (id, workspace_id, target_role_id, display_name, status) VALUES ($1, $2, $3, $4, 'active')", [
    "agent_model_call",
    workspaceId,
    "role_model_call",
    "Agent"
  ]);
  await pool.query(
    "INSERT INTO persona_chat_sessions (id, workspace_id, persona_agent_id, target_role_id, status) VALUES ($1, $2, $3, $4, 'active')",
    [sessionId, workspaceId, "agent_model_call", "role_model_call"]
  );
  await pool.query(
    "INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, channel, content_kind, text) VALUES ($1, $2, $3, 'user', 'chat', 'text', $4)",
    [userMessageId, workspaceId, sessionId, "Hi"]
  );
}

// Builds a representative insert input with all optional fields populated.
function fullRefInput(overrides: Partial<Parameters<typeof repository.insertModelCallRef>[0]> = {}) {
  return {
    id: `mcref_${randomUUID()}`,
    workspaceId,
    sessionId,
    userMessageId,
    callSeq: 1,
    callKind: "retrieval_loop" as const,
    modelRef: "endpoint_chat",
    status: "succeeded" as const,
    httpStatus: 200,
    latencyMs: 42,
    tokenUsage: { input_tokens: 10, output_tokens: 5 },
    promptTemplateId: "prompt.persona.chat_agent.system.v2",
    policyVersion: "persona-memory-v10-p0",
    reasoningEffort: "medium",
    thinkingType: "disabled",
    artifactUri: "artifact://local/model-calls/x.json",
    payloadSha256: "abc123",
    payloadBytes: 2048,
    truncated: false,
    ...overrides
  };
}

test("inserts and lists model-call references in call_seq order", async () => {
  await repository.insertModelCallRef(fullRefInput({ id: "mcref_2", callSeq: 2, callKind: "final_reply", reasoningEffort: "medium" }));
  await repository.insertModelCallRef(fullRefInput({ id: "mcref_1", callSeq: 1, callKind: "retrieval_loop" }));

  const refs = await repository.listModelCallRefs({ workspaceId, sessionId, userMessageId });

  expect(refs.map((ref) => ref.callSeq)).toEqual([1, 2]);
  expect(refs.map((ref) => ref.callKind)).toEqual(["retrieval_loop", "final_reply"]);
  expect(refs[0]?.tokenUsage).toEqual({ input_tokens: 10, output_tokens: 5 });
  expect(refs[0]?.reasoningEffort).toBe("medium");
  expect(typeof refs[0]?.createdAt).toBe("string");
});

test("omits null optional fields on a meta-only reference row", async () => {
  await repository.insertModelCallRef({
    id: "mcref_meta",
    workspaceId,
    sessionId,
    userMessageId,
    callSeq: 1,
    callKind: "retrieval_loop",
    modelRef: "endpoint_chat",
    status: "succeeded",
    latencyMs: 10,
    truncated: false
  });

  const [ref] = await repository.listModelCallRefs({ workspaceId, sessionId, userMessageId });

  expect(ref).toBeDefined();
  expect(ref).not.toHaveProperty("artifactUri");
  expect(ref).not.toHaveProperty("tokenUsage");
  expect(ref).not.toHaveProperty("httpStatus");
  expect(ref).not.toHaveProperty("payloadBytes");
  expect(ref?.truncated).toBe(false);
});

test("reads a reference by id only within its workspace scope", async () => {
  await repository.insertModelCallRef(fullRefInput({ id: "mcref_scope" }));

  await expect(repository.getModelCallRef({ workspaceId, id: "mcref_scope" })).resolves.toMatchObject({ id: "mcref_scope" });
  await expect(repository.getModelCallRef({ workspaceId: otherWorkspaceId, id: "mcref_scope" })).resolves.toBeUndefined();
  await expect(repository.getModelCallRef({ workspaceId, id: "mcref_missing" })).resolves.toBeUndefined();
});

test("insert is idempotent by id and never duplicates a retried row", async () => {
  await repository.insertModelCallRef(fullRefInput({ id: "mcref_idem", latencyMs: 42 }));
  await repository.insertModelCallRef(fullRefInput({ id: "mcref_idem", latencyMs: 999 }));

  const refs = await repository.listModelCallRefs({ workspaceId, sessionId, userMessageId });
  expect(refs).toHaveLength(1);
  expect(refs[0]?.latencyMs).toBe(42);
});
