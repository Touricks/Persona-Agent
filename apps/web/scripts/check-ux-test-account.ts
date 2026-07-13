// Final UX behavior test on the PROVIDED test account (goal condition): login as the real user,
// rebuild 博士's persona from the surviving staged source in workspace MyfirstWork, then chat with
// the EXACT greeting from referenceImage/ui-example.png ("你好，好久不见") plus follow-ups, capturing
// screenshots + reply text so naturalness can be judged against the reference screenshot's two
// failure modes (insufficient_profile refusal / count-to-ten stage acting).
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/ux-test-account");
const testEmail = "f36meng@gmail.com";
const testPassword = "hm06050821";
const workspaceId = "workspace_3fa9b634-5345-43a3-9a8b-d1369a1f7f19";
const stagedSourceDocumentId = "source_bc0676c1-4c34-4781-af1d-f2061c4cf7f8";
const targetDisplayName = "奈芙尔";
const chatTurns = ["你好，好久不见", "最近过得怎么样？", "如果一个计划进行到一半失败了，你会怎么办？"];

// Runs the login → rebuild → preview → chat flow on the real test account.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const evidence: Record<string, unknown> = { account: testEmail, workspaceId };

  try {
    await apiPost(page, "/api/auth/login", { email: testEmail, password: testPassword });

    const roles = ((await apiGet(page, `/api/workspaces/${workspaceId}/roles`)) as {
      roles: Array<{ id: string; displayName: string; profileClass: string }>;
    }).roles;
    const target = roles.find((role) => role.displayName === targetDisplayName);
    if (target === undefined) {
      throw new Error(`Target role '${targetDisplayName}' not found in the test workspace.`);
    }
    evidence.targetRoleId = target.id;

    // The staged source's 22 speakers were never binding-confirmed (the earlier build used the now
    // discarded sibling source), so bind them first: labels matching existing roles bind to those
    // roles, everything else becomes a context role (matching the dataset's unmatched policy).
    const speakers = (await apiGet(page, `/api/workspaces/${workspaceId}/sources/${stagedSourceDocumentId}/speakers`)) as {
      sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
    };
    const roleByName = new Map(roles.map((role) => [role.displayName, role]));
    for (const speaker of speakers.sourceSpeakers) {
      const existing = roleByName.get(speaker.sourceSpeakerLabel);
      await apiPut(
        page,
        `/api/workspaces/${workspaceId}/sources/${stagedSourceDocumentId}/speakers/${speaker.id}/binding-draft`,
        existing === undefined
          ? { decision: "create_new_context", displayName: speaker.sourceSpeakerLabel.slice(0, 60) }
          : { decision: existing.profileClass === "target" ? "bind_existing_target" : "bind_existing_context", roleId: existing.id }
      );
    }
    await apiPost(page, `/api/workspaces/${workspaceId}/sources/${stagedSourceDocumentId}/speaker-bindings`, {});

    // Rebuild the persona from the surviving staged source (versions were wiped by migration 0007).
    const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
      sourceDocumentIds: [stagedSourceDocumentId],
      targetRoleIds: [target.id],
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "profile-extract-section-v1"
    })) as { run: { id: string } };
    evidence.profileBuildRunId = started.run.id;

    // Watch the live per-section timeline briefly, then poll to terminal.
    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/build`, { waitUntil: "networkidle" });
    await page.waitForTimeout(8000);
    await page.screenshot({ path: resolve(outputDir, "01-build-live.png"), fullPage: true });
    let runStatus = "running";
    for (let attempt = 0; attempt < 120; attempt += 1) {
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

    // Preview with the relationship panel expanded for the layered-entries screenshot.
    await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/profile/preview`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    const relationshipHeading = page.getByText("Relationship Memory", { exact: false }).first();
    if (await relationshipHeading.isVisible().catch(() => false)) {
      await relationshipHeading.click().catch(() => undefined);
      await page.waitForTimeout(600);
    }
    await page.screenshot({ path: resolve(outputDir, "02-preview.png"), fullPage: true });
    const previewText = (await page.textContent("body")) ?? "";
    evidence.previewBadgesVisible = ["有内容", "无证据", "抽取失败"].some((label) => previewText.includes(label));

    // Chat with the reference screenshot's exact opening line plus follow-ups.
    const session = (await apiPost(page, `/api/workspaces/${workspaceId}/persona-chat/sessions`, { targetRoleId: target.id })) as {
      session: { id: string };
    };
    const sessionId = session.session.id;
    evidence.chatSessionId = sessionId;
    const replies: Array<Record<string, unknown>> = [];
    for (const [index, turn] of chatTurns.entries()) {
      const sent = (await apiPost(page, `/api/workspaces/${workspaceId}/persona-chat/sessions/${sessionId}/messages`, {
        messageText: turn
      })) as { userMessage?: { id: string }; message?: { id: string } };
      const userMessageId = sent.userMessage?.id ?? sent.message?.id ?? "";
      let replyStatus = "pending";
      let replyText = "";
      for (let attempt = 0; attempt < 50; attempt += 1) {
        await page.waitForTimeout(3000);
        const status = (await apiGet(
          page,
          `/api/workspaces/${workspaceId}/persona-chat/sessions/${sessionId}/messages/${userMessageId}/response-status`
        )) as Record<string, unknown>;
        const flat = JSON.stringify(status);
        const match = /"replyStatus":"(\w+)"/.exec(flat);
        replyStatus = match?.[1] ?? String(status.status ?? "pending");
        if (["answered", "needs_clarification", "insufficient_profile", "failed"].includes(replyStatus)) {
          const messages = (await apiGet(page, `/api/workspaces/${workspaceId}/persona-chat/sessions/${sessionId}/messages`)) as {
            messages: Array<{ sender: string; text?: string; messageText?: string }>;
          };
          const personaMessages = messages.messages.filter((message) => message.sender !== "user");
          const last = personaMessages[personaMessages.length - 1];
          replyText = last?.text ?? last?.messageText ?? "";
          break;
        }
      }
      replies.push({ turn, replyStatus, replyText });
      await page.goto(`${webBaseUrl}/workspaces/${workspaceId}/chat`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: resolve(outputDir, `03-chat-turn-${index + 1}.png`), fullPage: true });
    }
    evidence.replies = replies;

    // Naturalness heuristics vs the reference screenshot's failure modes.
    const allReplies = replies.map((reply) => String(reply.replyText)).join("\n");
    evidence.noRefusal = !allReplies.includes("暂时无法按指定人设") && replies.every((reply) => reply.replyStatus !== "insufficient_profile");
    evidence.noCountdownTheatrics = !/数到十|一，二，三/.test(allReplies);
    evidence.allAnswered = replies.every((reply) => reply.replyStatus === "answered");

    await writeFile(resolve(outputDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
}

// Issues one same-origin PUT through the Next proxy with the browser session cookies.
async function apiPut(page: Page, path: string, body: unknown): Promise<unknown> {
  const response = await page.request.put(`${webBaseUrl}${path}`, { data: body });
  if (!response.ok()) {
    throw new Error(`PUT ${path} failed with ${response.status()}: ${(await response.text()).slice(0, 300)}`);
  }

  return response.json();
}

// Issues one same-origin POST through the Next proxy with the browser session cookies.
async function apiPost(page: Page, path: string, body: unknown): Promise<unknown> {
  const response = await page.request.post(`${webBaseUrl}${path}`, { data: body });
  if (!response.ok()) {
    throw new Error(`POST ${path} failed with ${response.status()}: ${(await response.text()).slice(0, 300)}`);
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
  console.error(`ux-test-account check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
