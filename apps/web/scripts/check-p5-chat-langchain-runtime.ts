// Playwright validation for Persona Chat LangChain default-runtime evidence (ADR-017 v2 seven-tool
// surface). The script is fully self-bootstrapping: it registers a throwaway user through the Next
// same-origin proxy (pm_session cookie), imports a small Chinese conversation, runs Profile Build to
// completion, then drives four Persona Chat rounds through the browser UI and asserts canonical
// model-call evidence. No pre-seeded workspace/session env is required. Screenshots + evidence
// JSON land under output/playwright/p5-chat-langchain-runtime/ for the acceptance report.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type APIRequestContext, type Page } from "playwright";

type PersonaChatMessageContent =
  | { kind: "text"; text: string }
  | { kind: "tool_use"; text?: string; toolCalls: unknown[] }
  | { kind: "tool_result"; [key: string]: unknown };

interface PersonaChatMessage {
  id: string;
  sender: "user" | "assistant" | "system" | "tool";
  channel: "chat" | "trace";
  content: PersonaChatMessageContent;
  replyStatus?: "answered" | "needs_clarification" | "insufficient_profile";
}

// Projects the display/summary text from the content union (084). tool_result rows carry no text.
function projectMessageText(message: PersonaChatMessage): string {
  return message.content.kind === "tool_result" ? "" : message.content.text ?? "";
}

interface PersonaChatResponseStatus {
  sessionId: string;
  userMessageId: string;
  status: "pending" | "completed" | "failed";
  personaMessageId?: string;
  traceId?: string;
  failureCode?: string;
}

interface ModelCallMetadata {
  modelCallId: string;
  origin: { sessionId?: string; userMessageId?: string };
}

interface ModelCallList {
  modelCalls: ModelCallMetadata[];
}

interface ModelCallDetail {
  record?: { output?: { modelToolCalls?: unknown[] } };
}

interface RoundEvidence {
  chatScreenshot: string;
  replyStatus: "answered" | "needs_clarification" | "insufficient_profile";
  responseTextLength: number;
  sessionId: string;
  traceId: string;
  traceScreenshot: string;
  toolNames: string[];
  userMessageId: string;
}

interface FlowContext {
  page: Page;
  workspaceId: string;
  targetRoleId: string;
}

const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const outputDir = resolve(process.cwd(), "output/playwright/p5-chat-langchain-runtime");
// A short, run-unique startup code the seed session states and the verify session must recall.
const runMarker = Date.now().toString(36).toUpperCase();
const seedCode = `青石-${runMarker}`;

// Small Chinese conversation whose target speaker (老王) voices explicit, recurring project-rhythm
// habits so Profile Build produces Topic Memory the topic round can retrieve.
const seedConversation = [
  "小李 00:00:00",
  "老王，关于项目节奏这个话题，你一般怎么安排？",
  "",
  "老王 00:00:05",
  "项目节奏上我一贯的习惯是先定结论再补充理由，会议我倾向双周一次，把节奏留给执行。",
  "",
  "小李 00:00:10",
  "排期上呢？",
  "",
  "老王 00:00:15",
  "排期我坚持要留 buffer，遇到争议先安抚情绪再回到方案，用数据说话。",
  "",
  "小李 00:00:20",
  "明白，那我们先跑一版小方案验证。",
  "",
  "老王 00:00:25",
  "对，先跑个小实验再决定，下一步安排也照这个节奏来。"
].join("\n");

// Runs the self-bootstrapping P5 browser validation flow and writes structured evidence.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { height: 900, width: 1440 } });

  try {
    const bootstrap = await bootstrapWorkspace(page);
    const ctx: FlowContext = { page, workspaceId: bootstrap.workspaceId, targetRoleId: bootstrap.targetRoleId };

    // Seed session A: state the run-unique startup code so the later verify session can recall it via
    // the history tools (which never read the CURRENT session — tools.ts excludeSessionId).
    const seedSessionId = await startSession(ctx, "启动代号登记");
    await sendAndAssertRound(ctx, {
      expectedReplyStatus: "answered",
      messageText: `记一下，我们这个项目的启动代号是 ${seedCode}，请你务必记住，之后我会考你。`,
      name: "history-seed",
      sessionId: seedSessionId
    });

    // Topic round: ask about the recurring project-rhythm topic → answered + search_topic_memory.
    const topicSessionId = await startSession(ctx, "项目节奏话题");
    const topic = await sendAndAssertRound(ctx, {
      expectedReplyStatus: "answered",
      messageText: "关于“项目节奏”这个话题，你一贯是怎么看的？说说你在这个话题上一向的看法。",
      name: "topic",
      requiredToolName: "search_topic_memory",
      sessionId: topicSessionId
    });

    // Ambiguous round: an unresolvable referent → needs_clarification.
    const ambiguousSessionId = await startSession(ctx, "模糊指代");
    const ambiguous = await sendAndAssertRound(ctx, {
      expectedReplyStatus: "needs_clarification",
      messageText: "那件事你怎么看？",
      name: "ambiguous",
      sessionId: ambiguousSessionId
    });

    // Verify session B: a fresh session that must recall the seed code from an EARLIER session via the
    // cross-session history tools → answered + get_history_messages, reply contains the seed code.
    const verifySessionId = await startSession(ctx, "历史回忆验证");
    const history = await sendAndAssertRound(ctx, {
      expectedReplyStatus: "answered",
      messageText: "我们更早的一次历史会话里，我告诉过你这个项目的启动代号。请用历史记录工具查一下那个启动代号，然后原样告诉我。",
      name: "history",
      requiredToolName: "get_history_messages",
      sessionId: verifySessionId
    });

    const ambiguousReply = await getPersonaReply(ctx, ambiguous.sessionId, ambiguous.userMessageId);
    const historyReply = await getPersonaReply(ctx, history.sessionId, history.userMessageId);
    const questionMarkCount = countQuestionMarks(projectMessageText(ambiguousReply));
    const historyReplyText = projectMessageText(historyReply);

    const evidence = {
      workspaceId: ctx.workspaceId,
      targetRoleId: ctx.targetRoleId,
      runMarker,
      seedCode,
      topic: {
        ...topic,
        topicToolCalled: topic.toolNames.includes("search_topic_memory")
      },
      ambiguous: {
        ...ambiguous,
        oneQuestion: questionMarkCount === 1,
        questionMarkCount
      },
      history: {
        ...history,
        containsSeedCode: historyReplyText.includes(seedCode),
        historyToolCalled: history.toolNames.includes("get_history_messages"),
        listHistoryToolCalled: history.toolNames.includes("list_history_sessions"),
        manualContextCheck: `Reply must echo the earlier-session startup code ${seedCode} sourced through get_history_messages, not the current session.`
      }
    };

    await writeFile(resolve(outputDir, "p5-chat-langchain-runtime.json"), `${JSON.stringify(evidence, null, 2)}\n`);
    if (!evidence.history.containsSeedCode) {
      throw new Error(`history round reply did not echo the earlier-session startup code ${seedCode}.`);
    }
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
}

// Registers a throwaway user, imports the seed conversation, and runs Profile Build to completion.
async function bootstrapWorkspace(page: Page): Promise<{ workspaceId: string; targetRoleId: string }> {
  const email = `p5-langchain-${Date.now()}@example.test`;
  await apiPost(page, "/api/auth/register", { email, password: "p5-langchain-pass-1" });
  const workspace = (await apiPost(page, "/api/workspaces", { displayName: "P5 LangChain 验证" })) as { workspace: { id: string } };
  const workspaceId = workspace.workspace.id;

  const imported = (await apiPost(page, `/api/workspaces/${workspaceId}/sources`, {
    sourceKind: "uploaded_conversation",
    sourceFormat: "feishu_text",
    filename: "p5-langchain-seed.txt",
    rawText: seedConversation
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
  const targetRole = roles.find((role) => role.profileClass === "target");
  if (targetRole === undefined) {
    throw new Error("Bootstrap did not create a target role.");
  }

  const started = (await apiPost(page, `/api/workspaces/${workspaceId}/profile-builds`, {
    sourceDocumentIds: [sourceDocumentId],
    targetRoleIds: [targetRole.id],
    contextRoleIds: roles.filter((role) => role.profileClass === "context").map((role) => role.id),
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1"
  })) as { run: { id: string } };

  await waitFor("profile build completion", async () => {
    const trace = (await apiGet(page, `/api/workspaces/${workspaceId}/profile-builds/${started.run.id}/status`)) as {
      run: { status: string };
    };
    if (["failed", "cancelled"].includes(trace.run.status)) {
      throw new Error(`Profile build ${started.run.id} ended ${trace.run.status}.`);
    }
    return ["completed", "completed_no_delta", "completed_partial"].includes(trace.run.status) ? trace.run.status : undefined;
  });

  return { workspaceId, targetRoleId: targetRole.id };
}

// Creates an empty Persona Chat session through the same-origin Product API proxy.
async function startSession(ctx: FlowContext, title: string): Promise<string> {
  const response = (await apiPost(ctx.page, `/api/workspaces/${ctx.workspaceId}/persona-chat/sessions`, {
    targetRoleId: ctx.targetRoleId,
    title
  })) as { session: { id: string } };

  return response.session.id;
}

// Sends one message through the browser chat composer, then asserts persisted LangChain trace evidence.
async function sendAndAssertRound(
  ctx: FlowContext,
  input: {
    expectedReplyStatus?: "answered" | "needs_clarification" | "insufficient_profile";
    messageText: string;
    name: "topic" | "ambiguous" | "history" | "history-seed";
    requiredToolName?: string;
    sessionId: string;
  }
): Promise<RoundEvidence> {
  const { page, workspaceId } = ctx;
  await page.goto(`${webBaseUrl}/workspaces/${encodeURIComponent(workspaceId)}/chat/${encodeURIComponent(input.sessionId)}`);
  const composer = page.getByLabel("Message", { exact: true });
  await composer.waitFor({ state: "visible", timeout: 30_000 });
  await composer.fill(input.messageText);
  await page.getByRole("button", { name: "Send", exact: true }).click();

  const userMessage = await waitForUserMessage(ctx, input.sessionId, input.messageText);
  const status = await waitForCompletedStatus(ctx, input.sessionId, userMessage.id);
  const personaReply = await getPersonaReply(ctx, input.sessionId, userMessage.id);
  if (personaReply.replyStatus === undefined) {
    throw new Error(`${input.name} persona reply did not persist replyStatus.`);
  }
  const canonical = await waitFor("canonical model calls", () => getCanonicalRoundEvidence(ctx, input.sessionId, userMessage.id));
  const toolNames = canonical.toolNames;

  if (input.expectedReplyStatus !== undefined && personaReply.replyStatus !== input.expectedReplyStatus) {
    throw new Error(`${input.name} replyStatus ${personaReply.replyStatus ?? "undefined"} did not match ${input.expectedReplyStatus}.`);
  }
  // Backend-audit terminal tool rows persisted by the orchestrator for every reply regardless of
  // runtime (orchestrator.ts), plus the LangChain terminal reply-signal tool.
  for (const toolName of ["emit_persona_reply_signals", "assess_persona_reply_status", "generate_persona_reply"]) {
    if (!toolNames.includes(toolName)) {
      throw new Error(`${input.name} canonical model calls missing ${toolName}. Saw: ${toolNames.join(", ")}`);
    }
  }
  if (input.requiredToolName !== undefined && !toolNames.includes(input.requiredToolName)) {
    throw new Error(`${input.name} canonical model calls missing ${input.requiredToolName}. Saw: ${toolNames.join(", ")}`);
  }

  await page.reload();
  await page.getByText("Persona reply completed").first().waitFor({ timeout: 30_000 });
  const chatScreenshot = resolve(outputDir, `${input.name}-chat.png`);
  await page.screenshot({ fullPage: true, path: chatScreenshot });
  await page.goto(`${webBaseUrl}/workspaces/${encodeURIComponent(workspaceId)}/trace/model-calls/${encodeURIComponent(canonical.detailModelCallId)}`);
  await page.getByText("Sensitive model data").waitFor({ timeout: 20_000 });
  const traceScreenshot = resolve(outputDir, `${input.name}-trace.png`);
  await page.screenshot({ fullPage: true, path: traceScreenshot });

  return {
    chatScreenshot,
    replyStatus: personaReply.replyStatus,
    responseTextLength: projectMessageText(personaReply).length,
    sessionId: input.sessionId,
    traceId: status.traceId ?? canonical.detailModelCallId,
    traceScreenshot,
    toolNames,
    userMessageId: userMessage.id
  };
}

// Reads the persona reply for one user message after generation completes.
async function getPersonaReply(ctx: FlowContext, sessionId: string, userMessageId: string): Promise<PersonaChatMessage> {
  const detail = await apiGet<{ messages: PersonaChatMessage[] }>(
    ctx.page,
    `/api/workspaces/${ctx.workspaceId}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages`
  );
  const userIndex = detail.messages.findIndex((message) => message.id === userMessageId);
  const personaReply = detail.messages.slice(userIndex + 1).find((message) => message.sender === "assistant" && message.channel === "chat");
  if (personaReply === undefined) {
    throw new Error(`Persona reply for ${userMessageId} was not found.`);
  }

  return personaReply;
}

// Waits until a browser-submitted user message is visible through the Product API.
async function waitForUserMessage(ctx: FlowContext, sessionId: string, messageText: string): Promise<PersonaChatMessage> {
  return waitFor(`user message '${messageText}'`, async () => {
    const detail = await apiGet<{ messages: PersonaChatMessage[] }>(
      ctx.page,
      `/api/workspaces/${ctx.workspaceId}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages`
    );
    return detail.messages.find((message) => message.sender === "user" && projectMessageText(message) === messageText);
  });
}

// Waits until the worker completes the response for a user message.
async function waitForCompletedStatus(ctx: FlowContext, sessionId: string, userMessageId: string): Promise<PersonaChatResponseStatus> {
  return waitFor(`completed response for '${userMessageId}'`, async () => {
    const status = await apiGet<PersonaChatResponseStatus>(
      ctx.page,
      `/api/workspaces/${ctx.workspaceId}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(userMessageId)}/response-status`
    );
    if (status.status === "failed") {
      throw new Error(`Worker failed ${userMessageId}: ${status.failureCode ?? "unknown"}`);
    }
    return status.status === "completed" ? status : undefined;
  });
}

// Reads canonical model-call records for one chat turn and extracts model-emitted tool names.
async function getCanonicalRoundEvidence(
  ctx: FlowContext,
  sessionId: string,
  userMessageId: string
): Promise<{ detailModelCallId: string; toolNames: string[] } | undefined> {
  const list = await apiGet<ModelCallList>(ctx.page, `/api/workspaces/${ctx.workspaceId}/trace/model-calls?limit=100`);
  const calls = list.modelCalls.filter((call) => call.origin.sessionId === sessionId && call.origin.userMessageId === userMessageId);
  if (calls.length === 0) return undefined;
  const toolNames: string[] = [];
  for (const call of calls) {
    const detail = await apiGet<ModelCallDetail>(
      ctx.page,
      `/api/workspaces/${ctx.workspaceId}/trace/model-calls/${encodeURIComponent(call.modelCallId)}`
    );
    if (detail.record === undefined) return undefined;
    for (const toolCall of detail.record.output?.modelToolCalls ?? []) {
      const name = modelToolCallName(toolCall);
      if (name !== undefined) toolNames.push(name);
    }
  }
  return { detailModelCallId: calls[0]!.modelCallId, toolNames };
}

function modelToolCallName(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.name === "string") return record.name;
  if (typeof record.toolName === "string") return record.toolName;
  const nested = record.function;
  return typeof nested === "object" && nested !== null && !Array.isArray(nested) && typeof (nested as Record<string, unknown>).name === "string"
    ? ((nested as Record<string, unknown>).name as string)
    : undefined;
}

// Issues one same-origin GET through the Next proxy with the browser session cookies.
async function apiGet<T>(page: Page, path: string): Promise<T> {
  return proxyRequest<T>(page.request, "GET", path);
}

// Issues one same-origin POST through the Next proxy with the browser session cookies.
async function apiPost(page: Page, path: string, body: unknown): Promise<unknown> {
  return proxyRequest(page.request, "POST", path, body);
}

// Issues one same-origin PUT through the Next proxy with the browser session cookies.
async function apiPut(page: Page, path: string, body: unknown): Promise<unknown> {
  return proxyRequest(page.request, "PUT", path, body);
}

// Executes one same-origin Product API request and throws a detailed error for non-2xx responses.
async function proxyRequest<T>(request: APIRequestContext, method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const url = `${webBaseUrl}${path}`;
  const options = body === undefined ? {} : { data: body };
  const response =
    method === "GET" ? await request.get(url) : method === "POST" ? await request.post(url, options) : await request.put(url, options);
  const text = await response.text();
  if (!response.ok()) {
    throw new Error(`API ${method} ${path} failed ${response.status()}: ${text.slice(0, 400)}`);
  }

  return JSON.parse(text) as T;
}

// Polls an async condition until it returns a value or times out.
async function waitFor<T>(label: string, callback: () => Promise<T | undefined>): Promise<T> {
  const startedAt = Date.now();
  let lastError: unknown;
  while (Date.now() - startedAt < 180_000) {
    try {
      const value = await callback();
      if (value !== undefined) {
        return value;
      }
    } catch (error) {
      lastError = error;
      if (error instanceof Error && (error.message.includes("Worker failed") || error.message.includes("Profile build"))) {
        throw error;
      }
    }
    await new Promise((resolveTimeout) => setTimeout(resolveTimeout, 1_500));
  }

  throw new Error(`Timed out waiting for ${label}.${lastError instanceof Error ? ` Last error: ${lastError.message}` : ""}`);
}

// Counts Chinese and ASCII question marks in a reply.
function countQuestionMarks(text: string): number {
  return [...text].filter((character) => character === "?" || character === "？").length;
}

await main();
