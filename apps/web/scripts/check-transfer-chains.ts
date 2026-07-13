// Playwright acceptance for the Transfer module (ADR-020) — the three chains from the module
// CLAUDE.md cost discipline: ① workspace round trip and ③ upgrade connect run first with ZERO LLM
// spend; ② (person import → source import → one build append → chat smoke) runs last as the only
// provider-consuming chain. The source acceptance workspace is REUSED (never rebuilt); chain ③
// substitutes the actually-existing counterpart (玩家) because the built 博士 document references
// 玩家/哥伦比娅 rather than 少女, and synthesizes 玩家's package programmatically with honest
// hashes (the sanctioned programmatic-package discipline — 玩家 has no buildable document and the
// cost rules forbid a new build for acceptance).
//
// Usage:
//   pnpm --filter @persona-memory/web exec tsx scripts/check-transfer-chains.ts             # all three
//   SKIP_CHAIN2=1 pnpm --filter @persona-memory/web exec tsx scripts/check-transfer-chains.ts  # ①③ only
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/transfer-chains");
const testUserEmail = process.env.PERSONA_TEST_USER_EMAIL ?? "f36meng@gmail.com";
const testUserPassword = process.env.PERSONA_TEST_USER_PASSWORD ?? "hm06050821";
const acceptanceWorkspaceId = process.env.PERSONA_ACCEPTANCE_WORKSPACE_ID ?? "workspace_cccbb041-a4d4-4bdf-a0c9-8572153469c4";
const fixtureTranscriptPath = resolve(process.cwd(), "../../fixtures/chat-acceptance/1607-chapter1-feishu.txt");

interface RoleRow {
  id: string;
  displayName: string;
  profileClass: string;
  identityKind?: string;
  origin?: { workspaceId: string; roleId: string };
}

// Runs the three transfer acceptance chains and writes structured evidence plus screenshots.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const evidence: Record<string, unknown> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await apiPost(page, "/api/auth/login", { email: testUserEmail, password: testUserPassword });

    evidence.chain1 = await runChainOneWorkspaceRoundTrip(page);
    evidence.chain3 = await runChainThreeUpgradeConnect(page, browser);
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

// Chain ③: import 博士 into a fresh workspace (counterparts auto-land as context), then import the
// actually-existing counterpart 玩家's synthesized package → UI upgrade radio preselected → same
// roleId becomes target and 博士's relationship memory resolves the name in Preview. Zero LLM.
async function runChainThreeUpgradeConnect(page: Page, _browser: Browser): Promise<Record<string, unknown>> {
  const workspace = (await apiPost(page, "/api/workspaces", { displayName: "升格接通链" })) as { workspace: { id: string } };
  const workspaceId = workspace.workspace.id;

  const sourceRoles = await listRoles(page, acceptanceWorkspaceId);
  const doctorSourceRole = sourceRoles.find((role) => role.displayName === "「博士」");
  const playerSourceRole = sourceRoles.find((role) => role.displayName === "玩家");
  if (doctorSourceRole === undefined || playerSourceRole === undefined) {
    throw new Error("Acceptance workspace is missing 「博士」/玩家 roles.");
  }

  // Step 1: UI import of 博士's real exported package through the 3-step Stepper.
  const doctorPackage = await apiGetText(page, `/api/workspaces/${acceptanceWorkspaceId}/transfer/export?roleId=${doctorSourceRole.id}`);
  const doctorPackagePath = resolve(outputDir, "chain3-doctor-package.json");
  await writeFile(doctorPackagePath, doctorPackage, "utf8");

  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/transfer/import`, { waitUntil: "networkidle" });
  await page.setInputFiles('[data-testid="transfer-import-file-input"]', doctorPackagePath);
  await page.waitForSelector('[data-testid="transfer-import-decision-step"]');
  await page.screenshot({ path: resolve(outputDir, "chain3-doctor-decision-step.png"), fullPage: true });
  await page.click('[data-testid="transfer-import-start"]');
  await page.waitForSelector('[data-testid="transfer-import-result-step"]', { timeout: 60000 });
  await page.screenshot({ path: resolve(outputDir, "chain3-doctor-result-step.png"), fullPage: true });

  const rolesAfterDoctor = await listRoles(page, workspaceId);
  const doctorLanded = rolesAfterDoctor.find((role) => role.displayName === "「博士」");
  const playerLanded = rolesAfterDoctor.find((role) => role.displayName === "玩家");
  if (doctorLanded === undefined || playerLanded === undefined) {
    throw new Error("Doctor import did not land 「博士」/玩家 in the target workspace.");
  }
  const playerLandedAsContext = playerLanded.profileClass === "context";
  const playerOriginSticky = playerLanded.origin?.roleId === playerSourceRole.id;

  // Step 2: synthesize 玩家's own person package (honest hashes; origin = the acceptance identity).
  const playerPackagePath = resolve(outputDir, "chain3-player-package.json");
  await writeFile(
    playerPackagePath,
    JSON.stringify(buildSyntheticPlayerPackage(doctorSourceRole.id, playerSourceRole.id), null, 2),
    "utf8"
  );

  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/transfer/import`, { waitUntil: "networkidle" });
  await page.setInputFiles('[data-testid="transfer-import-file-input"]', playerPackagePath);
  await page.waitForSelector('[data-testid="transfer-import-decision-step"]');
  const upgradeRadio = page.locator('[data-testid="transfer-import-person-upgrade"] input');
  const upgradePreselected = await upgradeRadio.isChecked();
  await page.screenshot({ path: resolve(outputDir, "chain3-upgrade-decision-step.png"), fullPage: true });
  await page.click('[data-testid="transfer-import-start"]');
  await page.waitForSelector('[data-testid="transfer-import-result-step"]', { timeout: 60000 });
  await page.screenshot({ path: resolve(outputDir, "chain3-upgrade-result-step.png"), fullPage: true });

  // Assertions: SAME roleId upgraded to target; 博士's relationship memory resolves 玩家's name.
  const rolesAfterUpgrade = await listRoles(page, workspaceId);
  const playerAfterUpgrade = rolesAfterUpgrade.find((role) => role.id === playerLanded.id);
  const upgradedInPlace = playerAfterUpgrade?.profileClass === "target";
  const preview = (await apiGet(
    page,
    `/api/workspaces/${workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(doctorLanded.id)}`
  )) as { roleDisplayNames: Record<string, string>; personaDocument?: { relationshipMemories: Array<{ counterpartRoleId: string }> } };
  const doctorRelationshipCounterpartIds = preview.personaDocument?.relationshipMemories.map((memory) => memory.counterpartRoleId) ?? [];
  const relationshipPointsAtUpgradedRole = doctorRelationshipCounterpartIds.includes(playerLanded.id);
  const previewResolvesPlayerName = preview.roleDisplayNames[playerLanded.id] === "玩家";
  await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/preview?targetRoleId=${encodeURIComponent(doctorLanded.id)}`, {
    waitUntil: "networkidle"
  });
  await page.screenshot({ path: resolve(outputDir, "chain3-doctor-preview-after-upgrade.png"), fullPage: true });

  return {
    workspaceId,
    playerLandedAsContext,
    playerOriginSticky,
    upgradePreselected,
    upgradedInPlaceSameRoleId: upgradedInPlace,
    relationshipPointsAtUpgradedRole,
    previewResolvesPlayerName,
    substitutionNote: "博士 document references 玩家/哥伦比娅 (not 少女); 玩家 substituted per module CLAUDE.md fallback, its package synthesized programmatically (no extra build).",
    pass:
      playerLandedAsContext &&
      playerOriginSticky &&
      upgradePreselected &&
      upgradedInPlace &&
      relationshipPointsAtUpgradedRole &&
      previewResolvesPlayerName
  };
}

// Chain ②: the only provider-consuming chain — export 博士 → import into a fresh workspace →
// source-import the SAME acceptance transcript → bind_existing the 「博士」 speaker to the imported
// role (all other speakers excluded as other, keeping the single sanctioned build minimal) → one
// conversation_profile_merge build appended on the memory_import chain → chat smoke (1 round ≤ the
// 2-round budget).
async function runChainTwoFullPipeline(page: Page): Promise<Record<string, unknown>> {
  const sourceRoles = await listRoles(page, acceptanceWorkspaceId);
  const doctorSourceRole = sourceRoles.find((role) => role.displayName === "「博士」");
  if (doctorSourceRole === undefined) {
    throw new Error("Acceptance workspace is missing 「博士」.");
  }
  const doctorPackage = await apiGetText(page, `/api/workspaces/${acceptanceWorkspaceId}/transfer/export?roleId=${doctorSourceRole.id}`);
  const workspace = (await apiPost(page, "/api/workspaces", { displayName: "单人全链" })) as { workspace: { id: string } };
  const workspaceId = workspace.workspace.id;

  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/transfer/import`, {
    fileContent: doctorPackage,
    personDecision: { kind: "create", displayName: "「博士」" },
    counterpartDecisions: []
  })) as { personRoleId: string; commitId: string; embeddingIndexing: string };

  // Source import of the same fixture transcript (deterministic parse, no provider).
  const rawText = await readFile(fixtureTranscriptPath, "utf8");
  const sourceImported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "1607-chapter1-feishu.txt",
    rawText
  })) as { sourceDocument: { id: string } };
  const sourceDocumentId = sourceImported.sourceDocument.id;

  // RoleBinding: bind_existing the imported person; every other speaker is excluded as `other`.
  const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as {
    sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
  };
  let boundDoctorSpeaker = false;
  for (const speaker of speakers.sourceSpeakers) {
    const isDoctor = speaker.sourceSpeakerLabel === "「博士」";
    boundDoctorSpeaker = boundDoctorSpeaker || isDoctor;
    await apiPut(
      page,
      `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${speaker.id}/binding-draft`,
      isDoctor ? { decision: "bind_existing_target", roleId: imported.personRoleId } : { decision: "other" }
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
    messageText: "你还记得那夏镇发生的事吗？"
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
    boundDoctorSpeaker,
    buildRunId: started.run.id,
    buildStatus,
    activeCommitNumber: preview.activeCommit?.commitNumber,
    chatSessionId: session.session.id,
    chatStatus,
    pass:
      imported.embeddingIndexing === "queued" &&
      boundDoctorSpeaker &&
      ["completed", "completed_partial"].includes(buildStatus) &&
      (preview.activeCommit?.commitNumber ?? 0) >= 2 &&
      chatStatus === "completed"
  };
}

// Builds 玩家's synthetic person package with honest hashes (same stableStringify/sha256 discipline
// as the product): main role 玩家 carries the acceptance-workspace origin so the destination's
// auto-created context role origin-matches into the upgrade suggestion.
function buildSyntheticPlayerPackage(doctorSourceRoleId: string, playerSourceRoleId: string): unknown {
  const formatVersion = "persona-transfer.v1";
  const personaSchemaVersion = "persona-document.v12";
  const playerPackageRoleId = "pkg_role_player";
  const doctorPackageRoleId = "pkg_role_doctor";
  const document = {
    workspaceId: "pkg_workspace_origin",
    targetRoleId: playerPackageRoleId,
    personaCommitId: "pkg_commit_1",
    roleProfile: {
      summary: "沉默寡言的旅行者",
      identityFacts: [{ factId: "fact_player_1", statement: "在那夏镇醒来的旅行者" }],
      valuesAndMotivations: [],
      preferencesAndBoundaries: []
    },
    dialogueStyleProfile: {
      summary: "话少，内心独白多",
      tonePatterns: [{ patternId: "tone_player_1", summary: "简短直接" }],
      expressionPatterns: [],
      repairAndBoundaryPatterns: []
    },
    decisionActionProfile: {
      currentSummary: "遇事先调查再行动",
      records: [
        {
          entryId: "decision_player_1",
          importOrdinal: 1,
          sourceDocumentIds: ["src_doc_synthetic_1"],
          subject: "陌生环境",
          summary: "先调查周围",
          content: "在陌生环境里先观察调查，再决定行动。"
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: doctorPackageRoleId,
        currentSummary: "对「博士」保持警惕的熟人",
        entries: [
          {
            entryId: "relationship_player_1",
            importOrdinal: 1,
            sourceDocumentIds: ["src_doc_synthetic_1"],
            summary: "与「博士」有过交锋",
            knownFactsAboutCounterpart: [],
            interactionPatterns: [],
            relationshipBoundaries: []
          }
        ]
      }
    ],
    topicMemories: []
  };
  const documentHash = sha256(
    stableStringify({
      workspaceId: document.workspaceId,
      targetRoleId: document.targetRoleId,
      roleProfile: document.roleProfile,
      dialogueStyleProfile: document.dialogueStyleProfile,
      decisionActionProfile: document.decisionActionProfile,
      relationshipMemories: document.relationshipMemories,
      topicMemories: document.topicMemories
    })
  );
  const roles = [
    {
      id: doctorPackageRoleId,
      displayName: "「博士」",
      profileClass: "target",
      identityKind: "imported",
      origin: { workspaceId: acceptanceWorkspaceId, roleId: doctorSourceRoleId }
    },
    {
      id: playerPackageRoleId,
      displayName: "玩家",
      profileClass: "target",
      identityKind: "imported",
      origin: { workspaceId: acceptanceWorkspaceId, roleId: playerSourceRoleId }
    }
  ].sort((left, right) => left.id.localeCompare(right.id));
  const manifestDocuments = [{ roleId: playerPackageRoleId, documentHash }];
  const packageHash = sha256(
    stableStringify({ formatVersion, personaSchemaVersion, kind: "person", roles, documents: manifestDocuments })
  );

  return {
    formatVersion,
    personaSchemaVersion,
    kind: "person",
    manifest: { packageHash, documents: manifestDocuments },
    roles,
    documents: [{ roleId: playerPackageRoleId, document }]
  };
}

// Lists workspace roles (target/context registry) with origin provenance through the Next proxy.
async function listRoles(page: Page, workspaceId: string): Promise<RoleRow[]> {
  const response = (await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as { roles: RoleRow[] };
  return response.roles;
}

// Stringifies JSON values with sorted object keys (identical to the product hash discipline).
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

// Hashes a string with sha256/hex.
function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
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
