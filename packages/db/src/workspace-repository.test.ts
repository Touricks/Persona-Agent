// Workspace repository tests for catalog and workspace-home persisted read models.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { WorkspaceRepository } from "./workspace-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_workspace_repository_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const workspaceRepository = new WorkspaceRepository(pool);

// Opens an isolated schema for WorkspaceRepository integration tests.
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

test("reads an empty workspace home summary from persisted workspace state", async () => {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Empty Home Workspace", ownerId: "user_service_eval" });
  const summary = await workspaceRepository.getWorkspaceHomeSummary(workspace.id);

  expect(summary.workspace).toMatchObject({ id: workspace.id, displayName: "Empty Home Workspace" });
  expect(summary.counts).toMatchObject({
    sourceDocumentCount: 0,
    targetRoleCount: 0,
    contextRoleCount: 0,
    profileBuildRunCount: 0,
    activePersonaHeadCount: 0,
    chatSessionCount: 0,
    providerTraceCount: 0,
    chatTraceCount: 0,
    traceIssueCount: 0
  });
  expect(summary.modules).toContainEqual(expect.objectContaining({ key: "import", status: "waiting", primaryCount: 0 }));
  expect(summary.nextActions[0]).toMatchObject({ key: "import" });
  expect(summary.activity).toContainEqual(expect.objectContaining({ key: "workspace", detailText: "Empty Home Workspace" }));
});

test("reads workspace home module status from persisted product tables", async () => {
  const fixture = await createWorkspaceHomeFixture();
  const summary = await workspaceRepository.getWorkspaceHomeSummary(fixture.workspaceId);

  expect(summary.counts).toMatchObject({
    sourceDocumentCount: 1,
    pendingSourceDocumentCount: 1,
    targetRoleCount: 1,
    contextRoleCount: 1,
    profileBuildRunCount: 1,
    activePersonaHeadCount: 1,
    chatSessionCount: 1,
    providerTraceCount: 1,
    chatTraceCount: 1,
    traceIssueCount: 1
  });
  expect(summary.modules).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: "import", status: "ready", primaryCount: 1, attentionCount: 1 }),
      expect.objectContaining({ key: "roles", status: "ready", primaryCount: 2 }),
      expect.objectContaining({ key: "profileBuild", status: "ready", primaryCount: 1 }),
      expect.objectContaining({ key: "profilePreview", status: "ready", primaryCount: 1 }),
      expect.objectContaining({ key: "chat", status: "ready", primaryCount: 1 }),
      expect.objectContaining({ key: "trace", status: "ready", primaryCount: 3, attentionCount: 1 })
    ])
  );
  expect(summary.nextActions[0]).toMatchObject({ key: "roles" });
  expect(summary.activity.map((item) => item.key)).toEqual(expect.arrayContaining(["import", "profileBuild", "chat", "trace"]));
});

test("lists workspace catalog active profile commit from persisted head state", async () => {
  const fixture = await createWorkspaceHomeFixture();
  const summaries = await workspaceRepository.listWorkspaces("user_service_eval");
  const summary = summaries.find((workspaceSummary) => workspaceSummary.id === fixture.workspaceId);

  expect(summary?.activeProfile).toMatchObject({
    activeHeadCount: 1,
    commitNumber: 1
  });
  expect(summary?.counts).toMatchObject({
    targetRoleCount: 1,
    workspaceRoleCount: 2
  });
  expect(summary?.activeProfile?.targetRoleDisplayName).toContain("Target");
});

test("reads workspace active profile summary for the detail read model", async () => {
  const fixture = await createWorkspaceHomeFixture();
  const activeProfile = await workspaceRepository.getWorkspaceActiveProfileSummary(fixture.workspaceId);

  expect(activeProfile).toMatchObject({ activeHeadCount: 1, commitNumber: 1 });
  expect(activeProfile?.targetRoleDisplayName).toContain("Target");

  const emptyWorkspace = await workspaceRepository.createWorkspace({ displayName: "No Head WS", ownerId: "user_service_eval" });
  await expect(workspaceRepository.getWorkspaceActiveProfileSummary(emptyWorkspace.id)).resolves.toBeUndefined();
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

interface WorkspaceHomeFixture {
  workspaceId: string;
}

// Creates a persisted workspace home fixture without browser-local shortcuts.
async function createWorkspaceHomeFixture(): Promise<WorkspaceHomeFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspace = await workspaceRepository.createWorkspace({ displayName: `Home Fixture ${suffix}`, ownerId: "user_service_eval" });
  const sourceDocumentId = `source_home_${suffix}`;
  const targetRoleId = `role_target_${suffix}`;
  const contextRoleId = `role_context_${suffix}`;
  const profileBuildRunId = `profile_build_${suffix}`;
  const commitId = `persona_commit_${suffix}`;
  const agentId = `persona_agent_${suffix}`;
  const sessionId = `chat_session_${suffix}`;
  const userMessageId = `chat_message_${suffix}`;
  const chatTraceId = `chat_trace_${suffix}`;

  await pool.query(
    `INSERT INTO source_documents
       (id, workspace_id, source_kind, filename, raw_text_hash, retention_policy, parse_status, lifecycle_status)
     VALUES ($1, $2, 'uploaded_conversation', $3, $4, 'discard_after_successful_merge', 'parsed', 'staged')`,
    [sourceDocumentId, workspace.id, `home-${suffix}.jsonl`, `sha256:${suffix}`]
  );
  await pool.query(
    `INSERT INTO workspace_roles (id, workspace_id, display_name, profile_class)
     VALUES ($1, $2, $3, 'target'), ($4, $2, $5, 'context')`,
    [targetRoleId, workspace.id, `Target ${suffix}`, contextRoleId, `Context ${suffix}`]
  );
  await pool.query(
    `INSERT INTO profile_build_runs
       (id, workspace_id, source_document_ids, target_role_ids, context_role_ids, other_role_ids, status, policy_version, prompt_version)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, '[]'::jsonb, 'completed', 'policy.v1', 'prompt.v1')`,
    [profileBuildRunId, workspace.id, JSON.stringify([sourceDocumentId]), JSON.stringify([targetRoleId]), JSON.stringify([contextRoleId])]
  );
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, $2, $3, 1, 'conversation_profile_merge', $4, $5)`,
    [commitId, workspace.id, targetRoleId, `source-${suffix}`, `profile-${suffix}`]
  );
  await pool.query("INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id) VALUES ($1, $2, $3)", [
    workspace.id,
    targetRoleId,
    commitId
  ]);
  await pool.query(
    "INSERT INTO persona_agents (id, workspace_id, target_role_id, display_name, status) VALUES ($1, $2, $3, $4, 'active')",
    [agentId, workspace.id, targetRoleId, `Agent ${suffix}`]
  );
  await pool.query(
    "INSERT INTO persona_chat_sessions (id, workspace_id, persona_agent_id, target_role_id, default_commit_id, status, title) VALUES ($1, $2, $3, $4, $5, 'active', 'Home session')",
    [sessionId, workspace.id, agentId, targetRoleId, commitId]
  );
  await pool.query(
    "INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, text) VALUES ($1, $2, $3, 'user', 'Question from home test')",
    [userMessageId, workspace.id, sessionId]
  );
  await pool.query(
    `INSERT INTO provider_traces
       (id, workspace_id, profile_build_run_id, provider_surface_id, prompt_template_id, json_schema_id, policy_version, request_hash, parse_status)
     VALUES ($1, $2, $3, 'profile.extract.signal.v1', 'prompt.profile.extract.signal.v1', 'schema.profile.extract.signal.output.v1', 'policy.v1', $4, 'parsed')`,
    [`provider_trace_${suffix}`, workspace.id, profileBuildRunId, `hash-${suffix}`]
  );
  await pool.query(
    `INSERT INTO persona_chat_traces
       (id, workspace_id, session_id, user_message_id, target_role_ids, used_persona_commit_ids, used_profile_block_ids, tool_call_trace_ids, reply_status, prompt_version, policy_version)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, '[]'::jsonb, '[]'::jsonb, 'answered', 'prompt.chat.v1', 'policy.chat.v1')`,
    [chatTraceId, workspace.id, sessionId, userMessageId, JSON.stringify([targetRoleId]), JSON.stringify([commitId])]
  );
  await pool.query(
    `INSERT INTO trace_issues (id, workspace_id, trace_scope, scope_id, severity, issue_code, message)
     VALUES ($1, $2, 'profile_build', $3, 'info', 'home_fixture', 'Home fixture issue')`,
    [`trace_issue_${suffix}`, workspace.id, profileBuildRunId]
  );
  await pool.query("UPDATE source_documents SET updated_at = clock_timestamp() + interval '10 seconds' WHERE id = $1", [sourceDocumentId]);

  return { workspaceId: workspace.id };
}
