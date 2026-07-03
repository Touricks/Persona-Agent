// Playwright validation for Persona Chat LangChain default-runtime P5 evidence.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

interface PersonaChatSession {
  id: string;
}

interface PersonaChatMessage {
  id: string;
  sender: "user" | "persona_agent" | "assistant_system";
  text: string;
  replyStatus?: "answered" | "needs_clarification" | "insufficient_profile";
}

interface PersonaChatResponseStatus {
  status: "pending" | "completed" | "failed";
  personaMessageId?: string;
  traceId?: string;
  failureCode?: string;
}

interface PersonaChatToolCall {
  toolName: string;
  outputSummary: Record<string, unknown>;
}

interface PersonaChatTrace {
  id: string;
  strategy?: "fixed" | "langchain";
  fallbackReason?: string | null;
  rounds?: number;
  stopReason?: "completed" | "max_rounds" | "fallback" | "already_completed";
  replyStatus: "answered" | "needs_clarification" | "insufficient_profile";
}

interface TraceDetail {
  messages: PersonaChatMessage[];
  toolCalls: PersonaChatToolCall[];
  traces: PersonaChatTrace[];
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

interface P5Evidence {
  ambiguous: RoundEvidence & {
    oneQuestion: boolean;
    questionMarkCount: number;
  };
  history: RoundEvidence & {
    containsSeedCode: boolean;
    historyToolCalled: boolean;
    manualContextCheck: string;
  };
  topic: RoundEvidence & {
    topicToolCalled: boolean;
  };
}

const workspaceId = requiredEnv("PERSONA_P5_WORKSPACE_ID");
const targetRoleId = requiredEnv("PERSONA_P5_TARGET_ROLE_ID");
const historySessionId = requiredEnv("PERSONA_P5_HISTORY_SESSION_ID");
const webBaseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const apiBaseUrl = process.env.PERSONA_API_BASE_URL ?? "http://127.0.0.1:8787";
const outputDir = resolve(process.cwd(), "output/playwright/p5-chat-langchain-runtime");
const runMarker = new Date().toISOString().replace(/[-:.TZ]/gu, "").slice(0, 14);

// Runs the P5 browser validation flow and writes structured evidence.
async function main(): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { height: 900, width: 1440 } });

  try {
    const topicSession = await startSession("P5 browser topic session");
    const ambiguousSession = await startSession("P5 browser ambiguous session");
    const topic = await sendAndAssertRound(page, {
      expectedReplyStatus: "answered",
      messageText: `请结合项目节奏，给我一个下一步安排建议。（P5-${runMarker}）`,
      name: "topic",
      requiredToolName: "search_topic_profile_block",
      sessionId: topicSession.id
    });
    const ambiguous = await sendAndAssertRound(page, {
      expectedReplyStatus: "needs_clarification",
      messageText: "那件事你怎么看？",
      name: "ambiguous",
      sessionId: ambiguousSession.id
    });
    const history = await sendAndAssertRound(page, {
      expectedReplyStatus: "answered",
      messageText: `请先查看我的角色画像，并使用更早历史记录回忆这个长会话最早第1轮里我提到的启动代号是什么？（P5-${runMarker}）`,
      name: "history",
      requiredToolName: "get_chat_history_block",
      sessionId: historySessionId
    });

    const ambiguousReply = await getPersonaReply(ambiguous.sessionId, ambiguous.userMessageId);
    const historyReply = await getPersonaReply(history.sessionId, history.userMessageId);
    const questionMarkCount = countQuestionMarks(ambiguousReply.text);
    const evidence: P5Evidence = {
      topic: {
        ...topic,
        topicToolCalled: topic.toolNames.includes("search_topic_profile_block")
      },
      ambiguous: {
        ...ambiguous,
        oneQuestion: questionMarkCount === 1,
        questionMarkCount
      },
      history: {
        ...history,
        containsSeedCode: historyReply.text.includes("青石-17"),
        historyToolCalled: history.toolNames.includes("get_chat_history_block"),
        manualContextCheck: "Check whether the reply uses the seeded early-session code 青石-17 without relying on recent direct history."
      }
    };

    await writeFile(resolve(outputDir, "p5-chat-langchain-runtime.json"), `${JSON.stringify(evidence, null, 2)}\n`);
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await browser.close();
  }
}

// Creates an empty Persona Chat session through the public Product API.
async function startSession(title: string): Promise<PersonaChatSession> {
  const response = await apiRequest<{ session: PersonaChatSession }>(`/api/workspaces/${workspaceId}/persona-chat/sessions`, {
    body: JSON.stringify({ targetRoleId, title }),
    headers: { "Content-Type": "application/json" },
    method: "POST"
  });

  return response.session;
}

// Sends one message through the browser UI, then asserts Product API trace evidence.
async function sendAndAssertRound(
  page: Page,
  input: {
    expectedReplyStatus?: "answered" | "needs_clarification" | "insufficient_profile";
    messageText: string;
    name: "topic" | "ambiguous" | "history";
    requiredToolName?: string;
    sessionId: string;
  }
): Promise<RoundEvidence> {
  await page.goto(`${webBaseUrl}/workspaces/${encodeURIComponent(workspaceId)}/chat/${encodeURIComponent(input.sessionId)}`);
  await page.getByText("P5 验收目标").first().waitFor({ timeout: 15_000 });
  await page.getByLabel("Message").fill(input.messageText);
  await page.getByRole("button", { name: /^Send$/ }).click();
  const userMessage = await waitForUserMessage(input.sessionId, input.messageText);
  const status = await waitForCompletedStatus(input.sessionId, userMessage.id);
  const detail = await apiRequest<TraceDetail>(
    `/api/workspaces/${workspaceId}/trace/chat/${encodeURIComponent(input.sessionId)}/${encodeURIComponent(userMessage.id)}`
  );
  const trace = requiredTrace(detail, status.traceId);
  const toolNames = detail.toolCalls.map((toolCall) => toolCall.toolName);
  const personaReply = await getPersonaReply(input.sessionId, userMessage.id);
  if (trace.strategy !== "langchain") {
    throw new Error(`${input.name} trace ${trace.id} did not use langchain strategy.`);
  }
  if (trace.fallbackReason !== null && trace.fallbackReason !== undefined) {
    throw new Error(`${input.name} trace ${trace.id} unexpectedly used fallback: ${trace.fallbackReason}`);
  }
  if (input.expectedReplyStatus !== undefined && trace.replyStatus !== input.expectedReplyStatus) {
    throw new Error(`${input.name} trace ${trace.id} replyStatus ${trace.replyStatus} did not match ${input.expectedReplyStatus}.`);
  }
  for (const toolName of ["emit_persona_reply_signals", "assess_persona_reply_status", "generate_persona_reply"]) {
    if (!toolNames.includes(toolName)) {
      throw new Error(`${input.name} trace ${trace.id} missing ${toolName}.`);
    }
  }
  if (input.requiredToolName !== undefined && !toolNames.includes(input.requiredToolName)) {
    throw new Error(`${input.name} trace ${trace.id} missing ${input.requiredToolName}.`);
  }

  await page.reload();
  await page.getByText("Persona reply completed").first().waitFor({ timeout: 20_000 });
  const chatScreenshot = resolve(outputDir, `${input.name}-chat.png`);
  await page.screenshot({ fullPage: true, path: chatScreenshot });
  await page.goto(
    `${webBaseUrl}/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(input.sessionId)}/${encodeURIComponent(userMessage.id)}`
  );
  await page.getByText("Agent strategy").waitFor({ timeout: 15_000 });
  const traceScreenshot = resolve(outputDir, `${input.name}-trace.png`);
  await page.screenshot({ fullPage: true, path: traceScreenshot });

  return {
    chatScreenshot,
    replyStatus: trace.replyStatus,
    responseTextLength: personaReply.text.length,
    sessionId: input.sessionId,
    traceId: trace.id,
    traceScreenshot,
    toolNames,
    userMessageId: userMessage.id
  };
}

// Reads the persona reply for one user message after generation completes.
async function getPersonaReply(sessionId: string, userMessageId: string): Promise<PersonaChatMessage> {
  const detail = await apiRequest<{ messages: PersonaChatMessage[] }>(
    `/api/workspaces/${workspaceId}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages`
  );
  const userIndex = detail.messages.findIndex((message) => message.id === userMessageId);
  const personaReply = detail.messages.slice(userIndex + 1).find((message) => message.sender === "persona_agent");
  if (personaReply === undefined) {
    throw new Error(`Persona reply for ${userMessageId} was not found.`);
  }

  return personaReply;
}

// Waits until a browser-submitted user message is visible through the Product API.
async function waitForUserMessage(sessionId: string, messageText: string): Promise<PersonaChatMessage> {
  return waitFor(`user message '${messageText}'`, async () => {
    const detail = await apiRequest<{ messages: PersonaChatMessage[] }>(
      `/api/workspaces/${workspaceId}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages`
    );
    return detail.messages.find((message) => message.sender === "user" && message.text === messageText);
  });
}

// Waits until the worker completes the response for a user message.
async function waitForCompletedStatus(sessionId: string, userMessageId: string): Promise<PersonaChatResponseStatus> {
  return waitFor(`completed response for '${userMessageId}'`, async () => {
    const status = await apiRequest<PersonaChatResponseStatus>(
      `/api/workspaces/${workspaceId}/persona-chat/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(userMessageId)}/response-status`
    );
    if (status.status === "failed") {
      throw new Error(`Worker failed ${userMessageId}: ${status.failureCode ?? "unknown"}`);
    }
    return status.status === "completed" ? status : undefined;
  });
}

// Returns the trace row that matches the response-status trace id.
function requiredTrace(detail: TraceDetail, traceId: string | undefined): PersonaChatTrace {
  const trace = traceId === undefined ? detail.traces[0] : detail.traces.find((candidate) => candidate.id === traceId);
  if (trace === undefined) {
    throw new Error(`Trace '${traceId ?? "first"}' was not found.`);
  }

  return trace;
}

// Calls the Product API and throws a detailed error for non-2xx responses.
async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, init);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`API ${init.method ?? "GET"} ${path} failed ${response.status}: ${text}`);
  }

  return JSON.parse(text) as T;
}

// Polls an async condition until it returns a value or times out.
async function waitFor<T>(label: string, callback: () => Promise<T | undefined>): Promise<T> {
  const startedAt = Date.now();
  let lastError: unknown;
  while (Date.now() - startedAt < 120_000) {
    try {
      const value = await callback();
      if (value !== undefined) {
        return value;
      }
    } catch (error) {
      lastError = error;
      if (error instanceof Error && error.message.includes("Worker failed")) {
        throw error;
      }
    }
    await new Promise((resolveTimeout) => setTimeout(resolveTimeout, 1_000));
  }

  throw new Error(`Timed out waiting for ${label}.${lastError instanceof Error ? ` Last error: ${lastError.message}` : ""}`);
}

// Counts Chinese and ASCII question marks in a reply.
function countQuestionMarks(text: string): number {
  return [...text].filter((character) => character === "?" || character === "？").length;
}

// Reads a required environment variable for the validation run.
function requiredEnv(key: string): string {
  const value = process.env[key];
  if (value === undefined || value.length === 0) {
    throw new Error(`${key} is required.`);
  }

  return value;
}

await main();
