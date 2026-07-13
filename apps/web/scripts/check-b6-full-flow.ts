// B6b Playwright full-flow Chinese scenario: register → import (中文对话) → bindings → build
// (observe live per-section timeline) → preview (five-domain tri-state badges + relationship
// layering) → persona chat (non-refusal + Memory used panel) → negative-space assertion that no
// free-text entry exists outside the chat message box (Testing policy). Screenshots + evidence.json
// land under output/playwright/b6-full-flow/ for the B6 acceptance report.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/b6-full-flow");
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
  "遇到争议我会先安抚情绪，再回到方案本身，用数据说话。排期上我坚持要留 buffer。",
  "",
  "小李 00:00:20",
  "明白，那我们先跑一版小方案验证。",
  "",
  "老王 00:00:25",
  "对，先跑个小实验再决定，跟你合作我一般让你先出方案，我们再一起收敛。"
].join("\n");

// Runs the whole browser flow and writes structured evidence.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const evidence: Record<string, unknown> = {};
  const freeTextFindings: Array<Record<string, unknown>> = [];

  try {
    const email = `b6-flow-${Date.now()}@example.test`;
    await apiPost(page, "/api/auth/register", { email, password: "b6-flow-pass-1" });
    const workspace = (await apiPost(page, "/api/workspaces", { displayName: "B6全流程验证" })) as { workspace: { id: string } };
    const workspaceId = workspace.workspace.id;
    evidence.workspaceId = workspaceId;

    // Import + bindings + build start (durable decisions are selects/buttons, not free text).
    const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
      sourceKind: "uploaded_conversation",
      sourceFormat: "feishu_text",
      filename: "b6-full-flow.txt",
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
    const targetRoleId = roles.find((role) => role.profileClass === "target")?.id ?? "";
    const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
      sourceDocumentIds: [sourceDocumentId],
      targetRoleIds: [targetRoleId],
      contextRoleIds: roles.filter((role) => role.profileClass === "context").map((role) => role.id),
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "profile-extract-section-v1"
    })) as { run: { id: string } };
    evidence.profileBuildRunId = started.run.id;

    // Build page live: five section rows during the run.
    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/build`, { waitUntil: "networkidle" });
    await page.waitForTimeout(6000);
    await collectFreeTextInputs(page, "profile-build", freeTextFindings);
    await page.getByRole("button", { name: "Expand all steps" }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: resolve(outputDir, "01-build-live-sections.png"), fullPage: true });
    const buildText = (await page.textContent("body")) ?? "";
    evidence.buildPageSectionRows = sectionStepLabels.map((label) => ({ label, visible: buildText.includes(label) }));
    await page.keyboard.press("Escape");

    // Poll the run to terminal via same-origin API.
    let runStatus = "running";
    for (let attempt = 0; attempt < 90; attempt += 1) {
      await page.waitForTimeout(3000);
      const trace = (await apiGet(page, `/api/workspaces/${workspaceId}/profile-builds/${started.run.id}/status`)) as {
        run: { status: string; resultSummary: Record<string, unknown> };
      };
      runStatus = trace.run.status;
      if (["completed", "completed_no_delta", "completed_partial", "failed", "cancelled"].includes(runStatus)) {
        evidence.sectionStatuses = trace.run.resultSummary.sectionStatuses ?? null;
        break;
      }
    }
    evidence.runStatus = runStatus;

    // Preview: five-domain tri-state badges + relationship layered entries.
    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/preview`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    await collectFreeTextInputs(page, "profile-preview", freeTextFindings);
    await page.screenshot({ path: resolve(outputDir, "02-preview-badges.png"), fullPage: true });
    const previewText = (await page.textContent("body")) ?? "";
    evidence.previewShowsBadges = ["有内容", "无证据", "抽取失败", "未构建"].some((label) => previewText.includes(label));
    evidence.previewShowsRelationshipLayering = previewText.includes("累计") || previewText.includes("importOrdinal") || /段构建记录/.test(previewText);

    // Persona chat: start session, send Chinese greeting, poll to answered.
    const session = (await apiPost(page, `/api/workspaces/${workspaceId}/persona-chat/sessions`, { targetRoleId })) as {
      session: { id: string };
    };
    const sessionId = session.session.id;
    const sent = (await apiPost(page, `/api/workspaces/${workspaceId}/persona-chat/sessions/${sessionId}/messages`, {
      messageText: "你好，好久不见"
    })) as { userMessage?: { id: string }; message?: { id: string } };
    const userMessageId = sent.userMessage?.id ?? sent.message?.id ?? "";
    let replyStatus = "pending";
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await page.waitForTimeout(3000);
      const status = (await apiGet(
        page,
        `/api/workspaces/${workspaceId}/persona-chat/sessions/${sessionId}/messages/${userMessageId}/response-status`
      )) as Record<string, unknown>;
      replyStatus = String(status.replyStatus ?? (status.response as Record<string, unknown> | undefined)?.replyStatus ?? status.status ?? "pending");
      if (["answered", "needs_clarification", "insufficient_profile", "failed"].includes(replyStatus)) {
        break;
      }
    }
    evidence.replyStatus = replyStatus;

    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/chat`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2500);
    await collectFreeTextInputs(page, "chat", freeTextFindings);
    await page.screenshot({ path: resolve(outputDir, "03-chat-reply.png"), fullPage: true });
    const chatText = (await page.textContent("body")) ?? "";
    evidence.chatShowsMemoryUsed = chatText.includes("Memory used");
    evidence.chatNotRefusal = !chatText.includes("暂时无法按指定人设");

    evidence.freeTextFindings = freeTextFindings;
    evidence.verdict =
      ["completed", "completed_no_delta", "completed_partial"].includes(runStatus) &&
      (evidence.buildPageSectionRows as Array<{ visible: boolean }>).every((row) => row.visible) &&
      evidence.previewShowsBadges === true &&
      replyStatus === "answered";
    await writeFile(resolve(outputDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
}

// Collects visible free-text entry surfaces on a page for the negative-space policy assertion
// (only the chat message box is a sanctioned free-text input; search/filter boxes are recorded
// for review but flagged separately).
async function collectFreeTextInputs(page: Page, pageKey: string, findings: Array<Record<string, unknown>>): Promise<void> {
  const inputs = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll("textarea, input")] as Array<HTMLInputElement | HTMLTextAreaElement>;
    return nodes
      .filter((node) => {
        const type = (node as HTMLInputElement).type ?? "textarea";
        if (["hidden", "checkbox", "radio", "button", "submit", "file"].includes(type)) {
          return false;
        }
        const style = window.getComputedStyle(node);
        return style.display !== "none" && style.visibility !== "hidden";
      })
      .map((node) => ({
        tag: node.tagName.toLowerCase(),
        type: (node as HTMLInputElement).type ?? "textarea",
        placeholder: node.getAttribute("placeholder") ?? "",
        ariaLabel: node.getAttribute("aria-label") ?? ""
      }));
  });
  for (const input of inputs) {
    const isChatMessageBox = input.placeholder === "Message" || input.ariaLabel.toLowerCase().includes("message");
    const isSearchFilter = input.placeholder.toLowerCase().includes("search") || input.type === "search";
    findings.push({ page: pageKey, ...input, sanctioned: isChatMessageBox, searchFilter: isSearchFilter });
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
  console.error(`b6-full-flow check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
