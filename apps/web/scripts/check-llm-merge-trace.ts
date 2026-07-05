// Playwright validation for LLM merge trace evidence: register → import twice → build twice via Next proxy → verify Trace Console pages.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/llm-merge-trace");
const conversation = [
  "小李 00:00:00",
  "老王，这次项目节奏你怎么安排？",
  "",
  "老王 00:00:05",
  "我的习惯是先定结论再补充理由，项目会议我倾向双周一次，把节奏留给执行。",
  "",
  "小李 00:00:10",
  "遇到争议怎么办？",
  "",
  "老王 00:00:15",
  "遇到争议我会先安抚情绪，再回到方案本身，用数据说话。"
].join("\n");

// Runs the full browser-session merge validation flow and writes structured evidence.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const evidence: Record<string, unknown> = {};

  try {
    const email = `merge-trace-${Date.now()}@example.test`;
    await apiPost(page, "/api/auth/register", { email, password: "merge-trace-pass-1" });
    const workspace = (await apiPost(page, "/api/workspaces", { displayName: "LLM合并追踪" })) as { workspace: { id: string } };
    const workspaceId = workspace.workspace.id;
    evidence.workspaceId = workspaceId;

    const firstRun = await runBuildRound(page, workspaceId, 1);
    const secondRun = await runBuildRound(page, workspaceId, 2);
    evidence.firstRun = firstRun;
    evidence.secondRun = secondRun;

    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/trace`, { waitUntil: "networkidle" });
    await page.screenshot({ path: resolve(outputDir, "trace-overview.png"), fullPage: true });
    const overviewText = (await page.textContent("body")) ?? "";
    evidence.overviewListsBothRuns = overviewText.includes(firstRun.runId) && overviewText.includes(secondRun.runId);

    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/trace/profile-build/${firstRun.runId}`, { waitUntil: "networkidle" });
    await page.screenshot({ path: resolve(outputDir, "build-completed-detail.png"), fullPage: true });
    const completedText = (await page.textContent("body")) ?? "";
    evidence.completedDetailShowsMergeStep = /merge/iu.test(completedText);
    evidence.completedDetailRendered = completedText.includes(firstRun.runId);

    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/trace/profile-build/${secondRun.runId}`, { waitUntil: "networkidle" });
    await page.screenshot({ path: resolve(outputDir, "build-nodelta-detail.png"), fullPage: true });
    const noDeltaText = (await page.textContent("body")) ?? "";
    evidence.noDeltaDetailRendered = noDeltaText.includes(secondRun.runId);
    evidence.noDeltaDetailShowsNoDelta = /no[ _-]?delta/iu.test(noDeltaText);

    evidence.verdictB2 = firstRun.status === "completed" && firstRun.mergeStrategy === "llm";
    evidence.verdictB3 = secondRun.status === "completed_no_delta";
    await writeFile(resolve(outputDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
}

// Imports the fixed conversation once, confirms bindings, starts a build, and polls it to terminal status.
async function runBuildRound(page: Page, workspaceId: string, round: number): Promise<{ runId: string; status: string; mergeStrategy: unknown }> {
  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: `merge-trace-round${round}.txt`,
    rawText: conversation
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = imported.sourceDocument.id;

  const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
  };
  const existingRoles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; displayName: string; profileClass: string }>;
  }).roles;
  const decisions = speakers.sourceSpeakers.map((speaker) => {
    const wantTarget = speaker.sourceSpeakerLabel.includes("老王");
    const existing = existingRoles.find((role) => role.displayName === speaker.sourceSpeakerLabel);
    if (existing !== undefined) {
      return { sourceSpeakerId: speaker.id, decision: wantTarget ? "bind_existing_target" : "bind_existing_context", roleId: existing.id };
    }
    return { sourceSpeakerId: speaker.id, decision: wantTarget ? "create_new_target" : "create_new_context", displayName: speaker.sourceSpeakerLabel };
  });
  for (const { sourceSpeakerId, ...draftRequest } of decisions) {
    await apiPut(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${sourceSpeakerId}/binding-draft`, draftRequest);
  }
  await apiPost(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {});

  const roles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; displayName: string; profileClass: string }>;
  }).roles;
  const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: roles.filter((role) => role.profileClass === "target").map((role) => role.id),
    contextRoleIds: roles.filter((role) => role.profileClass === "context").map((role) => role.id),
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  })) as { run: { id: string } };

  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 3000));
    const trace = (await apiGet(page, `/api/workspaces/${workspaceId}/trace/profile-build/${started.run.id}`)) as {
      run: { status: string; resultSummary: Record<string, unknown> };
    };
    if (["completed", "completed_no_delta", "completed_partial", "failed", "cancelled"].includes(trace.run.status)) {
      const strategies = trace.run.resultSummary.mergeStrategies as Array<{ mergeStrategy?: string }> | undefined;
      return { runId: started.run.id, status: trace.run.status, mergeStrategy: strategies?.[0]?.mergeStrategy ?? null };
    }
  }

  return { runId: started.run.id, status: "timeout", mergeStrategy: null };
}

// Issues one same-origin POST through the Next proxy with the browser session cookies.
async function apiPost(page: Page, path: string, body: unknown): Promise<unknown> {
  const response = await page.request.post(`${webBaseUrl}${path}`, { data: body });
  if (!response.ok()) {
    throw new Error(`POST ${path} failed with ${response.status()}: ${(await response.text()).slice(0, 300)}`);
  }

  return response.json();
}

// Issues one same-origin PUT through the Next proxy with the browser session cookies.
async function apiPut(page: Page, path: string, body: unknown): Promise<unknown> {
  const response = await page.request.put(`${webBaseUrl}${path}`, { data: body });
  if (!response.ok()) {
    throw new Error(`PUT ${path} failed with ${response.status()}: ${(await response.text()).slice(0, 300)}`);
  }

  return response.json();
}

// Issues one same-origin GET through the Next proxy with the browser session cookies.
async function apiGet(page: Page, path: string): Promise<unknown> {
  const response = await page.request.get(`${webBaseUrl}${path}`);
  if (!response.ok()) {
    throw new Error(`GET ${path} failed with ${response.status()}: ${(await response.text()).slice(0, 300)}`);
  }

  return response.json();
}

await main();
