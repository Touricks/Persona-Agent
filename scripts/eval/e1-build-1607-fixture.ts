// One-time E1 acceptance fixture builder: imports TestData/1607-chapter1-feishu.txt once into a fresh
// workspace owned by the documented test account and runs a single profile build for the two allowed
// targets (「博士」 / 少女, everyone else context) per chat-module/CLAUDE.md cost discipline.
// Provider-backed; NOT part of the CI unit-test channel. Usage:
//   pnpm exec tsx scripts/eval/e1-build-1607-fixture.ts [--out <fixtureJsonPath>]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRuntimeEnv } from "../spikes/langchain-chat/common";

const API_BASE = "http://127.0.0.1:8787";
const TEST_USER_EMAIL = "f36meng@gmail.com";
const TEST_USER_PASSWORD = "hm06050821";
const WORKSPACE_NAME = "chat-e1-1607";
const SOURCE_PATH = "fixtures/chat-acceptance/1607-chapter1-feishu.txt";
const TARGET_LABELS = ["「博士」", "少女"] as const;
const BUILD_POLL_INTERVAL_MS = 6000;
const BUILD_POLL_TIMEOUT_MS = 40 * 60 * 1000;

interface SpeakerRow {
  id: string;
  sourceSpeakerLabel: string;
}

interface RoleRow {
  id: string;
  displayName: string;
  profileClass: string;
}

// Entry point: runs the import -> binding -> single dual-target build chain and prints fixture ids.
async function main(): Promise<void> {
  const outPath = parseOutPath(process.argv.slice(2));
  const env = loadRuntimeEnv();
  assertProviderGate(env);
  const cookie = await login();
  const health = (await request(cookie, "GET", "/api/system/health")) as { status?: string };
  if (health.status !== "ok") {
    throw new Error("Product API health check failed.");
  }

  const workspace = (await request(cookie, "POST", "/api/workspaces", { displayName: WORKSPACE_NAME })) as {
    workspace: { id: string };
  };
  const workspaceId = workspace.workspace.id;
  console.log(`workspace created: ${workspaceId}`);

  const rawText = readFileSync(join(process.cwd(), SOURCE_PATH), "utf8");
  const imported = (await request(cookie, "POST", `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "1607-chapter1-feishu.txt",
    rawText
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = imported.sourceDocument.id;
  console.log(`source imported: ${sourceDocumentId}`);

  const speakerList = (await request(cookie, "GET", `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: SpeakerRow[];
  };
  console.log(`parsed speakers: ${speakerList.sourceSpeakers.length}`);
  for (const speaker of speakerList.sourceSpeakers) {
    const isTarget = (TARGET_LABELS as readonly string[]).includes(speaker.sourceSpeakerLabel);
    await request(cookie, "PUT", `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${speaker.id}/binding-draft`, {
      decision: isTarget ? "create_new_target" : "create_new_context",
      displayName: speaker.sourceSpeakerLabel
    });
  }
  await request(cookie, "POST", `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {});
  console.log("speaker bindings confirmed");

  const roleList = (await request(cookie, "GET", `/api/workspaces/${workspaceId}/roles`)) as { roles: RoleRow[] };
  const targetRoles = roleList.roles.filter((role) => (TARGET_LABELS as readonly string[]).includes(role.displayName));
  const contextRoles = roleList.roles.filter(
    (role) => role.profileClass === "context" && !(TARGET_LABELS as readonly string[]).includes(role.displayName)
  );
  if (targetRoles.length !== TARGET_LABELS.length) {
    throw new Error(`Expected ${TARGET_LABELS.length} target roles, found ${targetRoles.length}.`);
  }
  console.log(`target roles: ${targetRoles.map((role) => `${role.displayName}=${role.id}`).join(", ")}`);

  const started = (await request(cookie, "POST", `/api/workspaces/${workspaceId}/profile-builds`, {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: targetRoles.map((role) => role.id),
    contextRoleIds: contextRoles.map((role) => role.id),
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  })) as { run: { id: string; status: string } };
  console.log(`profile build started: ${started.run.id} (${started.run.status})`);

  const finalStatus = await pollBuild(cookie, workspaceId, started.run.id);
  const fixture = {
    createdAt: new Date().toISOString(),
    workspaceId,
    sourceDocumentId,
    profileBuildRunId: started.run.id,
    buildStatus: finalStatus,
    targetRoles: targetRoles.map((role) => ({ roleId: role.id, displayName: role.displayName })),
    contextRoleCount: contextRoles.length
  };
  writeFileSync(outPath, JSON.stringify(fixture, null, 2));
  console.log(JSON.stringify({ event: "e1_fixture_built", ...fixture }, null, 2));
  if (finalStatus !== "completed" && finalStatus !== "completed_no_delta") {
    process.exitCode = 1;
  }
}

// Parses the optional --out flag with a report-directory default.
function parseOutPath(argv: string[]): string {
  const index = argv.indexOf("--out");
  if (index >= 0 && argv[index + 1] !== undefined) {
    return argv[index + 1] as string;
  }

  return "eval/reports/chat/e1-fixture-20260705.json";
}

// Requires healthy TEXT provider configuration before any provider-backed build starts.
function assertProviderGate(env: Record<string, string | undefined>): void {
  for (const key of ["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY"]) {
    if (env[key] === undefined || env[key]?.trim().length === 0) {
      throw new Error(`${key} is required for the E1 fixture build.`);
    }
  }
}

// Logs in as the documented test account and returns the pm_session cookie pair.
async function login(): Promise<string> {
  const response = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: TEST_USER_EMAIL, password: TEST_USER_PASSWORD })
  });
  if (!response.ok) {
    throw new Error(`Login failed with status ${response.status}: ${await response.text()}`);
  }
  const setCookie = response.headers.get("set-cookie");
  const match = setCookie === null ? null : /pm_session=([^;]+)/.exec(setCookie);
  if (match === null) {
    throw new Error("Login response did not set a pm_session cookie.");
  }

  return `pm_session=${match[1]}`;
}

// Issues one cookie-authenticated JSON request and throws with the response body on non-2xx.
async function request(cookie: string, method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      cookie,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    body: body === undefined ? null : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000)
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${method} ${path} failed with ${response.status}: ${text}`);
  }

  return text.length === 0 ? {} : JSON.parse(text);
}

// Polls the narrow Profile Build business-status contract until the run reaches a terminal status or
// times out. This eval must not revive the retired Trace profile-build route as a compatibility reader.
async function pollBuild(cookie: string, workspaceId: string, runId: string): Promise<string> {
  const deadline = Date.now() + BUILD_POLL_TIMEOUT_MS;
  let lastStatus = "";
  while (Date.now() < deadline) {
    const statusResponse = (await request(cookie, "GET", `/api/workspaces/${workspaceId}/profile-builds/${runId}/status`)) as {
      run?: { status?: string };
    };
    const status = statusResponse.run?.status ?? "unknown";
    if (status !== lastStatus) {
      console.log(`build status: ${status}`);
      lastStatus = status;
    }
    if (status === "completed" || status === "completed_no_delta" || status === "failed") {
      return status;
    }
    await new Promise((resolveSleep) => setTimeout(resolveSleep, BUILD_POLL_INTERVAL_MS));
  }

  throw new Error(`Build ${runId} did not reach a terminal status within ${BUILD_POLL_TIMEOUT_MS / 60000} minutes.`);
}

await main();
