// Playwright validation for B4 per-section extraction UI evidence: register → import → build via the
// Next proxy → assert the five extract_profile_patch:{section} timeline rows render on the Build page
// and the Trace Console detail page, then stage one durable completed_partial run (direct DB update of
// a real finished run — the fixed provider path rarely fails a single domain on demand) and assert the
// Build page renders the partial banner as a terminal (non-polling) state.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const postgresContainer = process.env.PERSONA_PG_CONTAINER ?? "persona-memory-postgres";
const outputDir = resolve(process.cwd(), "output/playwright/b4-section-build");
const sectionStepLabels = [
  "Extract Role & Identity candidates",
  "Extract Dialogue Style candidates",
  "Extract Decision / Action candidates",
  "Extract Relationship Memory candidates",
  "Extract Topic Memory candidates"
];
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

// Runs the browser validation flow and writes structured evidence for the B4 acceptance report.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const evidence: Record<string, unknown> = {};

  try {
    const email = `b4-section-${Date.now()}@example.test`;
    await apiPost(page, "/api/auth/register", { email, password: "b4-section-pass-1" });
    const workspace = (await apiPost(page, "/api/workspaces", { displayName: "B4分域抽取验证" })) as { workspace: { id: string } };
    const workspaceId = workspace.workspace.id;
    evidence.workspaceId = workspaceId;

    const run = await runBuild(page, workspaceId);
    evidence.completedRun = run;

    // Trace Console detail: the five per-section rows plus the per-section emit toolcalls.
    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/trace/profile-build/${run.runId}`, { waitUntil: "networkidle" });
    await page.screenshot({ path: resolve(outputDir, "trace-detail-sections.png"), fullPage: true });
    const traceText = (await page.textContent("body")) ?? "";
    evidence.traceDetailSectionRows = sectionStepLabels.map((label) => ({ label, visible: traceText.includes(label) }));
    evidence.traceDetailShowsEmitToolcalls = traceText.includes("emit_profile_section_signals");

    // Build page renders the timeline only for a queued/running run (completed runs live in Trace
    // Console), so the live-polling evidence is captured DURING a second build: open the page while
    // the run is running, then stage a durable completed_partial state mid-run and assert polling
    // terminates on it with the partial banner (the fixed provider path cannot fail one domain on
    // demand, so the terminal state is staged via direct DB update of this real running run).
    const secondBuild = await startBuildWithoutWaiting(page, workspaceId);
    evidence.partialRun = secondBuild;
    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/build`, { waitUntil: "networkidle" });
    await page.waitForTimeout(6000);
    // The mission-control timeline collapses inactive steps by default; expand to read all 12 rows.
    await page.getByRole("button", { name: "Expand all steps" }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: resolve(outputDir, "build-page-sections-live.png"), fullPage: true });
    const buildPageText = (await page.textContent("body")) ?? "";
    evidence.buildPageSectionRows = sectionStepLabels.map((label) => ({ label, visible: buildPageText.includes(label) }));
    // The expanded timeline is a modal overlay; close it so the run-status banner is visible again.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);

    // Stop the worker before staging so no concurrent writer races the staged terminal state (the
    // page keeps polling the same run id; the next successful poll renders the partial banner).
    stopWorkerProcess();
    stagePartialState(secondBuild.runId);
    await page.waitForTimeout(8000);
    await page.screenshot({ path: resolve(outputDir, "build-page-partial.png"), fullPage: true });
    const partialText = (await page.textContent("body")) ?? "";
    evidence.partialBannerRendered = partialText.includes("Build completed with gaps");

    evidence.verdictSectionsRendered =
      (evidence.buildPageSectionRows as Array<{ visible: boolean }>).every((row) => row.visible) &&
      (evidence.traceDetailSectionRows as Array<{ visible: boolean }>).every((row) => row.visible);
    await writeFile(resolve(outputDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
}

// Imports the fixed conversation, confirms bindings, starts one build, and polls it to terminal status.
async function runBuild(page: Page, workspaceId: string): Promise<{ runId: string; status: string; sectionStatuses: unknown }> {
  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "b4-section-build.txt",
    rawText: conversation
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = imported.sourceDocument.id;

  const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
  };
  const existingRoles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; displayName: string }>;
  }).roles;
  for (const speaker of speakers.sourceSpeakers) {
    const wantTarget = speaker.sourceSpeakerLabel.includes("老王");
    const existing = existingRoles.find((role) => role.displayName === speaker.sourceSpeakerLabel);
    await apiPut(
      page,
      `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${speaker.id}/binding-draft`,
      existing === undefined
        ? { decision: wantTarget ? "create_new_target" : "create_new_context", displayName: speaker.sourceSpeakerLabel }
        : { decision: wantTarget ? "bind_existing_target" : "bind_existing_context", roleId: existing.id }
    );
  }
  await apiPost(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {});

  const roles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; profileClass: string }>;
  }).roles;
  const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: roles.filter((role) => role.profileClass === "target").map((role) => role.id),
    contextRoleIds: roles.filter((role) => role.profileClass === "context").map((role) => role.id),
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  })) as { run: { id: string } };

  for (let attempt = 0; attempt < 80; attempt += 1) {
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 3000));
    const trace = (await apiGet(page, `/api/workspaces/${workspaceId}/trace/profile-build/${started.run.id}`)) as {
      run: { status: string; resultSummary: Record<string, unknown> };
    };
    if (["completed", "completed_no_delta", "completed_partial", "failed", "cancelled"].includes(trace.run.status)) {
      return { runId: started.run.id, status: trace.run.status, sectionStatuses: trace.run.resultSummary.sectionStatuses ?? null };
    }
  }

  return { runId: started.run.id, status: "timeout", sectionStatuses: null };
}

// Starts one build in the already-bound workspace without waiting for a terminal status (the live
// Build page polling picks it up as the most recent queued/running run).
async function startBuildWithoutWaiting(page: Page, workspaceId: string): Promise<{ runId: string; status: string }> {
  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: `b4-section-build-partial-${Date.now()}.txt`,
    rawText: conversation
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = imported.sourceDocument.id;
  const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
  };
  const existingRoles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; displayName: string }>;
  }).roles;
  for (const speaker of speakers.sourceSpeakers) {
    const wantTarget = speaker.sourceSpeakerLabel.includes("老王");
    const existing = existingRoles.find((role) => role.displayName === speaker.sourceSpeakerLabel);
    await apiPut(
      page,
      `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${speaker.id}/binding-draft`,
      existing === undefined
        ? { decision: wantTarget ? "create_new_target" : "create_new_context", displayName: speaker.sourceSpeakerLabel }
        : { decision: wantTarget ? "bind_existing_target" : "bind_existing_context", roleId: existing.id }
    );
  }
  await apiPost(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {});
  const roles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; profileClass: string }>;
  }).roles;
  const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: roles.filter((role) => role.profileClass === "target").map((role) => role.id),
    contextRoleIds: roles.filter((role) => role.profileClass === "context").map((role) => role.id),
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  })) as { run: { id: string } };

  return { runId: started.run.id, status: "started" };
}

// Stages the durable completed_partial shape the worker writes when a non-core domain fails on the
// final delivery attempt (UI read-model validation only; the run id is a real running build).
function stagePartialState(runId: string): void {
  runStagingSql(
    `UPDATE profile_build_steps
        SET status = 'failed',
            output_summary = jsonb_build_object('sectionStatus', 'failed_provider'),
            error_summary = jsonb_build_object('kind', 'failed_provider', 'message', 'staged for UI validation')
      WHERE profile_build_run_id = '${runId}' AND step_name = 'extract_profile_patch:topic_memory'`
  );
  runStagingSql(
    `UPDATE profile_build_runs
        SET status = 'completed_partial',
            result_summary = coalesce(result_summary, '{}'::jsonb) || jsonb_build_object(
              'sectionStatuses', jsonb_build_object(
                'role_profile', 'extracted',
                'dialogue_style', 'extracted',
                'decision_action', 'empty_no_evidence',
                'relationship_memory', 'empty_no_evidence',
                'topic_memory', 'failed_provider'
              )
            )
      WHERE id = '${runId}'`
  );
}

// Applies one staging statement through the repository's Postgres container (run ids are backend
// UUID-suffixed identifiers generated in this script's flow, not user input).
function runStagingSql(sql: string): void {
  execFileSync("docker", ["exec", postgresContainer, "psql", "-U", "persona_memory", "-d", "persona_memory", "-c", sql], {
    stdio: ["ignore", "pipe", "pipe"]
  });
}

// Stops the local dev worker so staged terminal state is not raced by in-flight build writes.
// The operator restarts the worker after this script (see the B4 acceptance report runbook).
function stopWorkerProcess(): void {
  try {
    execFileSync("pkill", ["-f", "tsx src/dev-worker.ts"], { stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    // pkill exits nonzero when no process matched; a missing worker is acceptable here.
  }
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

main().catch((error) => {
  console.error(`b4-section-build check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
