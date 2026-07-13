// Playwright acceptance for the Transfer module (ADR-020) — the three chains from the module
// acceptance cost discipline: ① workspace round trip and ③ upgrade connect run first with ZERO LLM
// spend; ② (person import → source import → one build append → chat smoke) runs last as the only
// provider-consuming chain. The source acceptance workspace is REUSED (never rebuilt) and must be
// supplied explicitly; chain ③ uses the real 雷利尔/索琳蒂丝 person packages from that workspace.
//
// Usage:
//   pnpm --filter @persona-memory/web exec tsx scripts/check-transfer-chains.ts             # all three
//   SKIP_CHAIN2=1 pnpm --filter @persona-memory/web exec tsx scripts/check-transfer-chains.ts  # ①③ only
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/transfer-chains");
const testUserEmail = process.env.PERSONA_TEST_USER_EMAIL ?? "f36meng@gmail.com";
const testUserPassword = process.env.PERSONA_TEST_USER_PASSWORD ?? "hm06050821";
const acceptanceWorkspaceId = requireAcceptanceWorkspaceId();
const fixtureTranscriptPath = resolve(process.cwd(), "../../fixtures/chat-acceptance/1604-chapter0-feishu.txt");

interface RoleRow {
  id: string;
  displayName: string;
  profileClass: string;
  identityKind?: string;
  origin?: { workspaceId: string; roleId: string };
}

// Requires an explicit 1604 acceptance workspace so the retired 1607 fixture cannot be reused silently.
function requireAcceptanceWorkspaceId(): string {
  const workspaceId = process.env.PERSONA_ACCEPTANCE_WORKSPACE_ID?.trim();
  if (workspaceId === undefined || workspaceId.length === 0) {
    throw new Error("PERSONA_ACCEPTANCE_WORKSPACE_ID is required and must identify a 1604 workspace containing 雷利尔/索琳蒂丝.");
  }

  return workspaceId;
}

// Validates that the configured workspace is the current dual-target 1604 acceptance baseline.
function requireAcceptanceRoles(roles: RoleRow[]): { rayel: RoleRow; solintis: RoleRow } {
  const rayel = roles.find((role) => role.displayName === "雷利尔" && role.profileClass === "target");
  const solintis = roles.find((role) => role.displayName === "索琳蒂丝" && role.profileClass === "target");
  if (rayel === undefined || solintis === undefined) {
    throw new Error("PERSONA_ACCEPTANCE_WORKSPACE_ID must reference a workspace with target roles 雷利尔 and 索琳蒂丝.");
  }

  return { rayel, solintis };
}

// Runs the three transfer acceptance chains and writes structured evidence plus screenshots.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const evidence: Record<string, unknown> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await apiPost(page, "/api/auth/login", { email: testUserEmail, password: testUserPassword });
    requireAcceptanceRoles(await listRoles(page, acceptanceWorkspaceId));

    evidence.chain1 = await runChainOneWorkspaceRoundTrip(page);
    evidence.chain3 = await runChainThreeUpgradeConnect(page);
    if (process.env.SKIP_CHAIN2 === "1") {
      evidence.chain2 = { skipped: true, reason: "SKIP_CHAIN2=1" };
    } else {
      evidence.chain2 = await runChainTwoFullPipeline(page);
    }
  } finally {
    await writeFile(resolve(outputDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(evidence, null, 2));
    await browser.close();
  }
}

// Chain ①: UI export of the acceptance workspace (privacy dialog + blob download) → UI Workbench
// import dialog → structural comparison of registry/snapshots/origins. Zero LLM.
async function runChainOneWorkspaceRoundTrip(page: Page): Promise<Record<string, unknown>> {
  const sourceRoles = await listRoles(page, acceptanceWorkspaceId);

  // UI export with the checkbox-gated privacy dialog and a real browser download.
  await page.goto(`${webBaseUrl}/workspaces/${acceptanceWorkspaceId}/transfer/export`, { waitUntil: "networkidle" });
  await page.screenshot({ path: resolve(outputDir, "chain1-export-page.png"), fullPage: true });
  await page.click('[data-testid="transfer-export-workspace-button"]');
  await page.getByRole("checkbox").check();
  await page.screenshot({ path: resolve(outputDir, "chain1-privacy-dialog.png") });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "确认导出" }).click();
  const download = await downloadPromise;
  const downloadedFileName = download.suggestedFilename();
  const packagePath = resolve(outputDir, "chain1-workspace-package.json");
  await download.saveAs(packagePath);
  await page.waitForSelector('[data-testid="transfer-export-success"]');
  await page.screenshot({ path: resolve(outputDir, "chain1-export-success.png"), fullPage: true });
  const pkg = JSON.parse(await readFile(packagePath, "utf8")) as {
    kind: string;
    roles: RoleRow[];
    documents: unknown[];
    workspaceName?: string;
  };

  // UI Workbench two-step import dialog with the downloaded file.
  await page.goto(`${webBaseUrl}/workbench`, { waitUntil: "networkidle" });
  await page.click('[data-testid="workbench-import-workspace"]');
  await page.setInputFiles('[data-testid="import-workspace-file-input"]', packagePath);
  await page.waitForSelector('[data-testid="import-workspace-name"]');
  await page.screenshot({ path: resolve(outputDir, "chain1-import-dialog-step2.png") });
  await page.fill('[data-testid="import-workspace-name"] input', "回环工作区");
  await page.click('[data-testid="import-workspace-submit"]');
  await page.waitForURL(/\/workspaces\/[^/]+$/u, { timeout: 60000 });
  const importedWorkspaceId = decodeURIComponent(page.url().split("/workspaces/")[1] ?? "");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: resolve(outputDir, "chain1-imported-workspace-home.png"), fullPage: true });

  // Structural comparison: registry names/classes/identity, snapshot count, sticky origins.
  const importedRoles = await listRoles(page, importedWorkspaceId);
  const nameClassOf = (roles: RoleRow[]): string[] =>
    roles.map((role) => `${role.displayName}:${role.profileClass}:${role.identityKind ?? "imported"}`).sort();
  const registryMatches = JSON.stringify(nameClassOf(sourceRoles)) === JSON.stringify(nameClassOf(importedRoles));
  const allOriginsPointAtSource = importedRoles.every((role) => role.origin?.workspaceId === acceptanceWorkspaceId);
  const userSelfPreserved = importedRoles.some((role) => role.identityKind === "user_self");
  const homeSummary = (await apiGet(page, `/api/workspaces/${importedWorkspaceId}/home-summary`)) as {
    summary: { modules: Array<{ key: string; status: string; primaryCount: number }> };
  };
  const transferExportModule = homeSummary.summary.modules.find((module) => module.key === "transferExport");
  const transferImportModule = homeSummary.summary.modules.find((module) => module.key === "transferImport");

  return {
    downloadedFileName,
    packageKind: pkg.kind,
    packageWorkspaceName: pkg.workspaceName,
    packageRoleCount: pkg.roles.length,
    packageSnapshotCount: pkg.documents.length,
    importedWorkspaceId,
    registryMatches,
    allOriginsPointAtSource,
    userSelfPreserved,
    transferExportModule,
    transferImportModule,
    pass:
      pkg.kind === "workspace" &&
      registryMatches &&
      allOriginsPointAtSource &&
      userSelfPreserved &&
      transferExportModule?.status === "ready" &&
      transferImportModule?.primaryCount === pkg.documents.length
  };
}

// Chain ③: import 雷利尔 into a fresh workspace (counterparts auto-land as context), then import
// 索琳蒂丝's real person package → UI upgrade radio preselected → same roleId becomes target and
// 雷利尔's relationship memory resolves the upgraded name in Preview. Zero LLM.
async function runChainThreeUpgradeConnect(page: Page): Promise<Record<string, unknown>> {
  const workspace = (await apiPost(page, "/api/workspaces", { displayName: "升格接通链" })) as { workspace: { id: string } };
  const workspaceId = workspace.workspace.id;

  const sourceRoles = await listRoles(page, acceptanceWorkspaceId);
  const { rayel: rayelSourceRole, solintis: solintisSourceRole } = requireAcceptanceRoles(sourceRoles);

  // Step 1: UI import of 雷利尔's real exported package through the 3-step Stepper.
  const rayelPackage = await apiGetText(page, `/api/workspaces/${acceptanceWorkspaceId}/transfer/export?roleId=${rayelSourceRole.id}`);
  const rayelPackagePath = resolve(outputDir, "chain3-rayel-package.json");
  await writeFile(rayelPackagePath, rayelPackage, "utf8");

  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/transfer/import`, { waitUntil: "networkidle" });
  await page.setInputFiles('[data-testid="transfer-import-file-input"]', rayelPackagePath);
  await page.waitForSelector('[data-testid="transfer-import-decision-step"]');
  await page.screenshot({ path: resolve(outputDir, "chain3-rayel-decision-step.png"), fullPage: true });
  await page.click('[data-testid="transfer-import-start"]');
  await page.waitForSelector('[data-testid="transfer-import-result-step"]', { timeout: 60000 });
  await page.screenshot({ path: resolve(outputDir, "chain3-rayel-result-step.png"), fullPage: true });

  const rolesAfterRayel = await listRoles(page, workspaceId);
  const rayelLanded = rolesAfterRayel.find((role) => role.displayName === "雷利尔");
  const solintisLanded = rolesAfterRayel.find((role) => role.displayName === "索琳蒂丝");
  if (rayelLanded === undefined || solintisLanded === undefined) {
    throw new Error("雷利尔 import did not land 雷利尔/索琳蒂丝 in the target workspace.");
  }
  const solintisLandedAsContext = solintisLanded.profileClass === "context";
  const solintisOriginSticky = solintisLanded.origin?.roleId === solintisSourceRole.id;

  // Step 2: export and import 索琳蒂丝's real person package from the same acceptance workspace.
  const solintisPackage = await apiGetText(
    page,
    `/api/workspaces/${acceptanceWorkspaceId}/transfer/export?roleId=${solintisSourceRole.id}`
  );
  const solintisPackagePath = resolve(outputDir, "chain3-solintis-package.json");
  await writeFile(solintisPackagePath, solintisPackage, "utf8");

  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/transfer/import`, { waitUntil: "networkidle" });
  await page.setInputFiles('[data-testid="transfer-import-file-input"]', solintisPackagePath);
  await page.waitForSelector('[data-testid="transfer-import-decision-step"]');
  const upgradeRadio = page.locator('[data-testid="transfer-import-person-upgrade"] input');
  const upgradePreselected = await upgradeRadio.isChecked();
  await page.screenshot({ path: resolve(outputDir, "chain3-upgrade-decision-step.png"), fullPage: true });
  await page.click('[data-testid="transfer-import-start"]');
  await page.waitForSelector('[data-testid="transfer-import-result-step"]', { timeout: 60000 });
  await page.screenshot({ path: resolve(outputDir, "chain3-upgrade-result-step.png"), fullPage: true });

  // Assertions: SAME roleId upgraded to target; 雷利尔's relationship memory resolves 索琳蒂丝's name.
  const rolesAfterUpgrade = await listRoles(page, workspaceId);
  const solintisAfterUpgrade = rolesAfterUpgrade.find((role) => role.id === solintisLanded.id);
  const upgradedInPlace = solintisAfterUpgrade?.profileClass === "target";
  const preview = (await apiGet(
    page,
    `/api/workspaces/${workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(rayelLanded.id)}`
  )) as { roleDisplayNames: Record<string, string>; personaDocument?: { relationshipMemories: Array<{ counterpartRoleId: string }> } };
  const rayelRelationshipCounterpartIds = preview.personaDocument?.relationshipMemories.map((memory) => memory.counterpartRoleId) ?? [];
  const relationshipPointsAtUpgradedRole = rayelRelationshipCounterpartIds.includes(solintisLanded.id);
  const previewResolvesSolintisName = preview.roleDisplayNames[solintisLanded.id] === "索琳蒂丝";
  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/preview?targetRoleId=${encodeURIComponent(rayelLanded.id)}`, {
    waitUntil: "networkidle"
  });
  await page.screenshot({ path: resolve(outputDir, "chain3-rayel-preview-after-upgrade.png"), fullPage: true });

  return {
    workspaceId,
    solintisLandedAsContext,
    solintisOriginSticky,
    upgradePreselected,
    upgradedInPlaceSameRoleId: upgradedInPlace,
    relationshipPointsAtUpgradedRole,
    previewResolvesSolintisName,
    sourcePackages: ["雷利尔", "索琳蒂丝"],
    pass:
      solintisLandedAsContext &&
      solintisOriginSticky &&
      upgradePreselected &&
      upgradedInPlace &&
      relationshipPointsAtUpgradedRole &&
      previewResolvesSolintisName
  };
}

// Chain ②: the only provider-consuming chain — export 雷利尔 → import into a fresh workspace →
// source-import the SAME acceptance transcript → bind_existing the 雷利尔 speaker to the imported
// role (all other speakers excluded as other, keeping the single sanctioned build minimal) → one
// conversation_profile_merge build appended on the memory_import chain → chat smoke (1 round ≤ the
// 2-round budget).
async function runChainTwoFullPipeline(page: Page): Promise<Record<string, unknown>> {
  const sourceRoles = await listRoles(page, acceptanceWorkspaceId);
  const { rayel: rayelSourceRole } = requireAcceptanceRoles(sourceRoles);
  const rayelPackage = await apiGetText(page, `/api/workspaces/${acceptanceWorkspaceId}/transfer/export?roleId=${rayelSourceRole.id}`);
  const workspace = (await apiPost(page, "/api/workspaces", { displayName: "单人全链" })) as { workspace: { id: string } };
  const workspaceId = workspace.workspace.id;

  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/transfer/import`, {
    fileContent: rayelPackage,
    personDecision: { kind: "create", displayName: "雷利尔" },
    counterpartDecisions: []
  })) as { personRoleId: string; commitId: string; embeddingIndexing: string };

  // Source import of the same fixture transcript (deterministic parse, no provider).
  const rawText = await readFile(fixtureTranscriptPath, "utf8");
  const sourceImported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "1604-chapter0-feishu.txt",
    rawText
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = sourceImported.sourceDocument.id;

  // RoleBinding: bind_existing the imported person; every other speaker is excluded as `other`.
  const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
  };
  let boundRayelSpeaker = false;
  for (const speaker of speakers.sourceSpeakers) {
    const isRayel = speaker.sourceSpeakerLabel === "雷利尔";
    boundRayelSpeaker = boundRayelSpeaker || isRayel;
    await apiPut(
      page,
      `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${speaker.id}/binding-draft`,
      isRayel ? { decision: "bind_existing_target", roleId: imported.personRoleId } : { decision: "other" }
    );
  }
  await apiPost(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {});

  // One appended build on top of the memory_import commit.
  const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: [imported.personRoleId],
    contextRoleIds: [],
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  })) as { run: { id: string } };
  let buildStatus = "timeout";
  for (let attempt = 0; attempt < 200; attempt += 1) {
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 5000));
    const trace = (await apiGet(page, `/api/workspaces/${workspaceId}/profile-builds/${started.run.id}/status`)) as {
      run: { status: string };
    };
    if (["completed", "completed_no_delta", "completed_partial", "failed", "cancelled"].includes(trace.run.status)) {
      buildStatus = trace.run.status;
      break;
    }
  }

  // Chain audit: the commit chain opens with memory_import and appends conversation_profile_merge.
  const preview = (await apiGet(
    page,
    `/api/workspaces/${workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(imported.personRoleId)}`
  )) as { versionTimeline?: Array<{ commitNumber: number }>; activeCommit?: { commitNumber: number } };
  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/preview?targetRoleId=${encodeURIComponent(imported.personRoleId)}`, {
    waitUntil: "networkidle"
  });
  await page.screenshot({ path: resolve(outputDir, "chain2-preview-after-build.png"), fullPage: true });

  // Chat smoke (1 round, within the ≤2-round budget).
  const session = (await apiPost(page, `/api/workspaces/${workspaceId}/persona-chat/sessions`, {
    targetRoleId: imported.personRoleId
  })) as { session: { id: string } };
  const sent = (await apiPost(page, `/api/workspaces/${workspaceId}/persona-chat/sessions/${session.session.id}/messages`, {
    messageText: "你在黑日王朝的特务机关里主要负责什么工作？"
  })) as { message: { id: string } };
  let chatStatus = "timeout";
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 3000));
    const status = (await apiGet(
      page,
      `/api/workspaces/${workspaceId}/persona-chat/sessions/${session.session.id}/messages/${sent.message.id}/response-status`
    )) as { status: string };
    if (status.status === "completed" || status.status === "failed") {
      chatStatus = status.status;
      break;
    }
  }
  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/chat/${session.session.id}`, { waitUntil: "networkidle" });
  await page.screenshot({ path: resolve(outputDir, "chain2-chat-smoke.png"), fullPage: true });

  return {
    workspaceId,
    importedPersonRoleId: imported.personRoleId,
    memoryImportCommitId: imported.commitId,
    embeddingIndexing: imported.embeddingIndexing,
    boundRayelSpeaker,
    buildRunId: started.run.id,
    buildStatus,
    activeCommitNumber: preview.activeCommit?.commitNumber,
    chatSessionId: session.session.id,
    chatStatus,
    pass:
      imported.embeddingIndexing === "queued" &&
      boundRayelSpeaker &&
      ["completed", "completed_partial"].includes(buildStatus) &&
      (preview.activeCommit?.commitNumber ?? 0) >= 2 &&
      chatStatus === "completed"
  };
}

// Lists workspace roles (target/context registry) with origin provenance through the Next proxy.
async function listRoles(page: Page, workspaceId: string): Promise<RoleRow[]> {
  const response = (await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as { roles: RoleRow[] };
  return response.roles;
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

// Issues one same-origin GET and returns the raw response text (export package body).
async function apiGetText(page: Page, path: string): Promise<string> {
  const response = await page.request.get(`${webBaseUrl}${path}`);
  if (!response.ok()) {
    throw new Error(`GET ${path} failed with ${response.status()}: ${(await response.text()).slice(0, 300)}`);
  }
  return response.text();
}

await main();
