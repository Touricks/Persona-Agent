// Playwright single-flight verification for workspace Profile Build idempotency (slice D). Seeds a
// build-ready workspace under a fresh account, then proves the workspace single-flight guarantee end
// to end: (1) Start Profile Build is enabled on a ready scope with no in-flight run; (2) two same-frame
// POSTs to /profile-builds resolve to exactly one 201 plus one 409 whose error.code is
// PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT; (3) the reloaded page disables Start and shows the in-flight
// notice; (4) a UI double-click on a fresh ready workspace still yields exactly one queued run.
// Evidence (assertions, run ids, status codes) plus screenshots land under
// output/playwright/profile-build-single-flight/ for the slice D acceptance report. Each run registers
// a fresh account and fresh workspaces so repeated runs never pollute each other.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/profile-build-single-flight");
const conflictErrorCode = "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT";
const startButtonName = "Start Profile Build";
const inFlightNoticeText = "A profile build is already queued or running";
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
  "遇到争议我会先安抚情绪，再回到方案本身，用数据说话。排期上我坚持要留 buffer。",
  "",
  "小李 00:00:20",
  "明白，那我们先跑一版小方案验证。",
  "",
  "老王 00:00:25",
  "对，先跑个小实验再决定，跟你合作我一般让你先出方案，我们再一起收敛。"
].join("\n");

interface BuildRequestBody {
  contextRoleIds: string[];
  policyVersion: string;
  promptVersion: string;
  sourceDocumentIds: string[];
  targetRoleIds: string[];
}

interface SeededWorkspace {
  buildRequest: BuildRequestBody;
  workspaceId: string;
}

interface ConcurrentPostResult {
  code?: string | undefined;
  runId?: string | undefined;
  status: number;
}

interface TraceOverview {
  profileBuilds: Array<{ profileBuildRunId: string; status: string }>;
}

// Runs the four-step single-flight verification and writes structured evidence.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const evidence: Record<string, unknown> = {};

  try {
    const email = `pb-single-flight-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
    await apiPost(page, "/api/auth/register", { email, password: "pb-single-flight-pass-1" });
    evidence.account = email;

    // Workspace A carries the concurrency (step 2) and reload (step 3) assertions.
    const workspaceA = await seedBuildReadyWorkspace(page, "单飞行验证A");
    evidence.workspaceA = workspaceA.workspaceId;

    await page.goto(`${webBaseUrl}/workspaces/${workspaceA.workspaceId}/profile/build`, { waitUntil: "networkidle" });
    const startButton = page.getByRole("button", { name: startButtonName });
    await startButton.waitFor({ state: "visible", timeout: 20000 });

    // Step 1: ready scope, no in-flight run → Start is clickable.
    const step1Enabled = await startButton.isEnabled();
    evidence.step1_startEnabledOnReadyScope = step1Enabled;
    await page.screenshot({ path: resolve(outputDir, "01-ready-start-enabled.png"), fullPage: true });

    // Step 2: two same-frame POSTs → exactly one 201 + one 409 conflict.
    const concurrent = await postConcurrentBuilds(page, workspaceA.workspaceId, workspaceA.buildRequest);
    const statuses = concurrent.map((result) => result.status).sort((left, right) => left - right);
    const created = concurrent.find((result) => result.status === 201);
    const conflicted = concurrent.find((result) => result.status === 409);
    evidence.step2_statuses = statuses;
    evidence.step2_exactlyOne201OneConflict = statuses.length === 2 && statuses[0] === 201 && statuses[1] === 409;
    evidence.step2_conflictErrorCode = conflicted?.code ?? null;
    evidence.step2_conflictCodeMatches = conflicted?.code === conflictErrorCode;
    evidence.step2_createdRunId = created?.runId ?? null;

    // Step 3: after reload the queued run disables Start and surfaces the in-flight notice.
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText(inFlightNoticeText).first().waitFor({ state: "visible", timeout: 20000 });
    const startButtonAfterReload = page.getByRole("button", { name: startButtonName });
    const step3Disabled = await startButtonAfterReload.isDisabled();
    const reloadBodyText = (await page.textContent("body")) ?? "";
    evidence.step3_startDisabledAfterReload = step3Disabled;
    evidence.step3_inFlightNoticeVisible = reloadBodyText.includes(inFlightNoticeText);
    await page.screenshot({ path: resolve(outputDir, "02-reload-start-disabled-inflight.png"), fullPage: true });

    // Step 4: a fresh ready workspace, UI double-click on Start → still exactly one queued run.
    const workspaceB = await seedBuildReadyWorkspace(page, "单飞行验证B");
    evidence.workspaceB = workspaceB.workspaceId;
    await page.goto(`${webBaseUrl}/workspaces/${workspaceB.workspaceId}/profile/build`, { waitUntil: "networkidle" });
    const startButtonB = page.getByRole("button", { name: startButtonName });
    await startButtonB.waitFor({ state: "visible", timeout: 20000 });
    await startButtonB.dblclick();
    await page.waitForTimeout(3000);
    const traceB = (await apiGet(page, `/api/workspaces/${workspaceB.workspaceId}/trace?limit=10`)) as TraceOverview;
    evidence.step4_runCountAfterDoubleClick = traceB.profileBuilds.length;
    evidence.step4_exactlyOneRun = traceB.profileBuilds.length === 1;
    evidence.step4_runId = traceB.profileBuilds[0]?.profileBuildRunId ?? null;
    evidence.step4_runStatus = traceB.profileBuilds[0]?.status ?? null;
    await page.screenshot({ path: resolve(outputDir, "03-double-click-single-run.png"), fullPage: true });

    evidence.verdict =
      evidence.step1_startEnabledOnReadyScope === true &&
      evidence.step2_exactlyOne201OneConflict === true &&
      evidence.step2_conflictCodeMatches === true &&
      evidence.step3_startDisabledAfterReload === true &&
      evidence.step3_inFlightNoticeVisible === true &&
      evidence.step4_exactlyOneRun === true;

    await writeFile(resolve(outputDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(evidence, null, 2));
    if (evidence.verdict !== true) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

// Seeds one build-ready workspace (processed source + confirmed bindings + target/context roles) and
// returns its id plus the request body that a Start Profile Build click would send.
async function seedBuildReadyWorkspace(page: Page, displayName: string): Promise<SeededWorkspace> {
  const workspace = (await apiPost(page, "/api/workspaces", { displayName })) as { workspace: { id: string } };
  const workspaceId = workspace.workspace.id;
  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "single-flight-seed.txt",
    rawText: conversation
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = imported.sourceDocument.id;
  const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
  };
  for (const speaker of speakers.sourceSpeakers) {
    const wantTarget = speaker.sourceSpeakerLabel.includes("老王");
    await apiPut(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${speaker.id}/binding-draft`, {
      decision: wantTarget ? "create_new_target" : "create_new_context",
      displayName: speaker.sourceSpeakerLabel
    });
  }
  await apiPost(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {});
  const roles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
    roles: Array<{ id: string; displayName: string; profileClass: string }>;
  }).roles;
  const buildRequest: BuildRequestBody = {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: roles.filter((role) => role.profileClass === "target").map((role) => role.id),
    contextRoleIds: roles.filter((role) => role.profileClass === "context").map((role) => role.id),
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  };

  return { workspaceId, buildRequest };
}

// Fires two identical Profile Build POSTs in the same frame from the page context (browser cookies,
// same-origin Next proxy) and returns each response's status, typed error code, and created run id.
async function postConcurrentBuilds(page: Page, workspaceId: string, body: BuildRequestBody): Promise<ConcurrentPostResult[]> {
  // The two POSTs are issued via anonymous arrows passed straight to Promise.all. Named inner
  // functions would be wrapped by the tsx/esbuild keepNames __name helper, which is undefined in the
  // serialized browser context and throws ReferenceError there.
  return await page.evaluate(
    ({ path, payload }) =>
      Promise.all(
        [0, 1].map(async () => {
          const response = await fetch(path, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload)
          });
          const parsed = (await response.json().catch(() => null)) as
            | { error?: { code?: string }; run?: { id?: string } }
            | null;

          return { status: response.status, code: parsed?.error?.code, runId: parsed?.run?.id };
        })
      ),
    { path: `/api/workspaces/${workspaceId}/profile-builds`, payload: body }
  );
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
  console.error(`profile-build single-flight check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
