// Browser viewport-fit check for PersonaMemory Observatory routes.
import { writeSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { createViewportEvaluationInput, type ViewportEvaluationInput } from "./viewport-fit-input";
import { createViewportFitSummary, serializeViewportFitSummary } from "./viewport-fit-report";

interface ViewportFitRoute {
  label: string;
  path: string;
}

// Per-viewport check kind: desktop asserts skeleton-fits-one-screen; mobile is the legacy horizontal-only
// guard; reflow (320px) asserts WCAG 1.4.10 reflow — no horizontal scroll plus critical-component reachability.
type ViewportKind = "desktop" | "mobile" | "reflow";

interface ViewportFitResult {
  canvasFailures: string[];
  criticalComponentFailures: string[];
  documentScrollDeltaX: number;
  documentScrollDeltaY: number;
  fitsCriticalComponents: boolean;
  fitsDocumentX: boolean;
  fitsDocumentY: boolean;
  fitsMainY: boolean;
  fitsSkeletonAnchors: boolean;
  label: string;
  mainScrollDeltaY: number;
  path: string;
  skeletonAnchorFailures: string[];
  viewport: string;
}

// Per-route skeleton anchors: elements that must be fully visible without any scrolling on desktop.
// Encodes the "skeleton fits one screen" acceptance rule so inner-scroll-layer regressions fail loudly.
const skeletonAnchorSelectors: Record<string, string[]> = {
  workbench: ["[data-testid='workbench-catalog-scroll']"],
  roles: [
    "[data-testid='role-class-panel-title-target']",
    "[data-testid='role-class-panel-title-context']",
    "[data-testid='speaker-binding-panel-title']",
    "[data-testid='pending-sources-title']",
    "[data-testid='processed-sources-title']"
  ],
  // Compact/forced-expanded Build states keep the readiness conclusion and write action above the fold;
  // scope/history remain scroll-reachable. Preview keeps the selected Persona plus current version summary.
  "profile-build": ["[data-testid='build-readiness-title']", "[data-testid='profile-build-start-action']"],
  "profile-preview": ["[data-testid='preview-target-selector-title']", "[data-testid='preview-commit-summary-title']"],
  // Chat's first-screen task is selected from the rendered state inside page.evaluate: composer for an
  // active conversation, contacts when selection is the task. Memory is reflow-only, never a skeleton anchor.
  chat: [],
  "workspace-home": ["[data-testid='workspace-home-title']", "[data-testid='workspace-home-module-grid']"],
  import: ["[data-testid='import-source-intake']", "[data-testid='import-result-panel']"],
  trace: ["[data-testid='trace-console-title']"]
};

// Per-route critical components that must stay reachable at the 320px reflow viewport (WCAG 1.4.10):
// each selector must scroll into view without horizontal clipping, proving reflowed content is not trapped
// behind an over-clipped ancestor. Slots for workspace-home / trace are filled by Slice B / C; the initial
// entries reuse known-good testids on already-correct routes so the reflow branch self-verifies (no false fail).
const criticalComponentSelectors: Record<string, string[]> = {
  workbench: ["[data-testid='workbench-catalog-scroll']"],
  roles: ["[data-testid='pending-sources-title']", "[data-testid='processed-sources-title']"],
  "profile-build": ["[data-testid='build-run-title']"],
  "profile-preview": ["[data-testid='preview-target-selector-title']"],
  chat: ["[data-testid='chat-memory-context-title']"],
  "workspace-home": ["[data-testid='workspace-home-module-grid']", "[data-testid='workspace-home-activity']"],
  import: ["[data-testid='import-source-intake']", "[data-testid='import-result-panel']"],
  trace: ["[data-testid='trace-detail-pane']", "[data-testid='trace-timeline-pane']"]
};

interface WorkspaceCatalogResponse {
  workspaces?: Array<{ id?: unknown }>;
}

const desktopViewports = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 800 }
] as const;
const mobileHorizontalViewport = { width: 390, height: 844 } as const;
const reflowViewport = { width: 320, height: 900 } as const;

interface ViewportCheckOutcome {
  error: Error | undefined;
  failures: ViewportFitResult[];
  results: ViewportFitResult[];
}

// Runs viewport-fit assertions and writes the compact acceptance summary before browser teardown.
// Browser shutdown can close the tsx event loop in some non-interactive runners, so reporting after the
// finally block is not reliable enough to serve as a contract gate.
export async function runViewportCheck(): Promise<ViewportCheckOutcome> {
  const baseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
  const requireMainVerticalFit = process.env.PERSONA_CHECK_MAIN_SCROLL === "1";
  const results: ViewportFitResult[] = [];
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  let failures: ViewportFitResult[] = [];
  let error: Error | undefined;
  let wroteSummary = false;

  try {
    browser = await chromium.launch({ args: ["--disable-extensions"], headless: true });
    // One shared context so the login session cookie carries into every route/viewport page (browser.newPage
    // would isolate cookies per page and leave workspace routes anonymous).
    context = await browser.newContext();
    await authenticate(context, baseUrl);
    const workspaceId = process.env.PERSONA_CHECK_WORKSPACE_ID ?? (await discoverWorkspaceId(context, baseUrl));
    const routes = buildViewportRoutes(workspaceId);

    for (const route of routes) {
      for (const viewport of desktopViewports) {
        const page = await newViewportPage(context, viewport);
        try {
          results.push(await checkRouteViewport(page, baseUrl, route, `${viewport.width}x${viewport.height}`, "desktop", requireMainVerticalFit));
        } finally {
          await page.close();
        }
      }

      const mobilePage = await newViewportPage(context, mobileHorizontalViewport);
      try {
        results.push(await checkRouteViewport(mobilePage, baseUrl, route, `${mobileHorizontalViewport.width}x${mobileHorizontalViewport.height}`, "mobile", false));
      } finally {
        await mobilePage.close();
      }

      const reflowPage = await newViewportPage(context, reflowViewport);
      try {
        results.push(await checkRouteViewport(reflowPage, baseUrl, route, `${reflowViewport.width}x${reflowViewport.height}`, "reflow", false));
      } finally {
        await reflowPage.close();
      }
    }
    failures = results.filter(
      (result) =>
        !result.fitsDocumentX ||
        !result.fitsDocumentY ||
        !result.fitsMainY ||
        !result.fitsSkeletonAnchors ||
        !result.fitsCriticalComponents ||
        result.canvasFailures.length > 0
    );
    writeViewportSummary(results.length, failures.length);
    wroteSummary = true;
    if (failures.length > 0) {
      error = new Error(`Viewport fit failed for ${failures.length} route/viewport combinations.`);
    }
  } catch (caught) {
    error = toError(caught);
    if (!wroteSummary) {
      writeViewportSummary(results.length, Math.max(failures.length, 1));
    }
  } finally {
    await context?.close().catch((closeError: unknown) => {
      error ??= toError(closeError);
    });
    await browser?.close().catch((closeError: unknown) => {
      error ??= toError(closeError);
    });
  }

  return { error, failures, results };
}

// Writes directly to stdout's file descriptor before browser/context teardown. `tsx` + non-interactive
// pnpm runners can otherwise lose buffered stream output while closing their event loop.
function writeViewportSummary(checked: number, failures: number): void {
  writeSync(1, serializeViewportFitSummary(createViewportFitSummary(checked, failures)));
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

// Bootstrap separates report execution from final failure propagation so teardown always completes first.
async function bootstrap(): Promise<void> {
  const outcome = await runViewportCheck();
  if (outcome.error === undefined) {
    return;
  }
  if (outcome.failures.length > 0) {
    writeSync(2, `${JSON.stringify({ failures: outcome.failures }, null, 2)}\n`);
  } else {
    writeSync(2, `${outcome.error.stack ?? outcome.error.message}\n`);
  }
  process.exitCode = 1;
}

// Signs the shared context into the test account so workspace-scoped routes render real read models.
// Auth is a genuine system boundary; without a session the workspace pages only render unavailable states and
// their ready-state anchors/panes never mount, so every sibling browser check script logs in the same way.
async function authenticate(context: BrowserContext, baseUrl: string): Promise<void> {
  const email = process.env.PERSONA_CHECK_EMAIL ?? "f36meng@gmail.com";
  const password = process.env.PERSONA_CHECK_PASSWORD ?? "hm06050821";
  const response = await context.request.post(new URL("/api/auth/login", baseUrl).toString(), { data: { email, password } });
  if (!response.ok()) {
    throw new Error(`Login failed with ${response.status()}: ${(await response.text()).slice(0, 200)}`);
  }
}

// Opens a page in the shared (authenticated) context sized to the given viewport before navigation.
async function newViewportPage(context: BrowserContext, viewport: { height: number; width: number }): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(viewport);

  return page;
}

// Discovers a real workspace id from the same-origin catalog when the caller did not provide one.
async function discoverWorkspaceId(context: BrowserContext, baseUrl: string): Promise<string | undefined> {
  try {
    const response = await context.request.get(new URL("/api/workspaces", baseUrl).toString());
    if (!response.ok()) {
      return undefined;
    }
    const body = (await response.json()) as WorkspaceCatalogResponse;
    const workspaceId = body.workspaces?.find((workspace) => typeof workspace.id === "string")?.id;

    return typeof workspaceId === "string" ? workspaceId : undefined;
  } catch {
    return undefined;
  }
}

// Builds the route checklist, adding workspace-scoped routes only when a durable workspace is available.
function buildViewportRoutes(workspaceId: string | undefined): ViewportFitRoute[] {
  const routes: ViewportFitRoute[] = [{ label: "workbench", path: "/workbench" }];
  if (workspaceId === undefined) {
    return routes;
  }

  const encodedWorkspaceId = encodeURIComponent(workspaceId);
  routes.push(
    { label: "workspace-home", path: `/workspaces/${encodedWorkspaceId}` },
    { label: "import", path: `/workspaces/${encodedWorkspaceId}/import` },
    { label: "roles", path: `/workspaces/${encodedWorkspaceId}/roles` },
    { label: "profile-build", path: `/workspaces/${encodedWorkspaceId}/profile/build` },
    { label: "profile-preview", path: `/workspaces/${encodedWorkspaceId}/profile/preview` },
    { label: "chat", path: `/workspaces/${encodedWorkspaceId}/chat` },
    { label: "trace", path: `/workspaces/${encodedWorkspaceId}/trace` }
  );

  const chatSessionId = process.env.PERSONA_CHECK_CHAT_SESSION_ID;
  const userMessageId = process.env.PERSONA_CHECK_CHAT_USER_MESSAGE_ID;
  const profileBuildRunId = process.env.PERSONA_CHECK_PROFILE_BUILD_RUN_ID;
  if (chatSessionId !== undefined) {
    const encodedSessionId = encodeURIComponent(chatSessionId);
    routes.push({ label: "trace-chat-session", path: `/workspaces/${encodedWorkspaceId}/trace/chat/${encodedSessionId}` });
    if (userMessageId !== undefined) {
      routes.push({
        label: "trace-chat-message",
        path: `/workspaces/${encodedWorkspaceId}/trace/chat/${encodedSessionId}/${encodeURIComponent(userMessageId)}`
      });
    }
  }
  if (profileBuildRunId !== undefined) {
    routes.push({ label: "trace-profile-build", path: `/workspaces/${encodedWorkspaceId}/trace/profile-build/${encodeURIComponent(profileBuildRunId)}` });
  }

  return routes;
}

// Opens one route and measures document/shell scroll extents plus per-viewport-kind reachability assertions.
async function checkRouteViewport(
  page: Page,
  baseUrl: string,
  route: ViewportFitRoute,
  viewport: string,
  viewportKind: ViewportKind,
  requireMainVerticalFit: boolean
): Promise<ViewportFitResult> {
  const url = new URL(route.path, baseUrl).toString();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("main[data-testid='app-shell-scroll-root']").waitFor({ timeout: 10000 });
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => undefined);

  // Desktop asserts the skeleton fits one screen; reflow (320px) asserts critical components stay reachable.
  const requireDocumentVerticalFit = viewportKind === "desktop";
  const anchorSelectors = viewportKind === "desktop" ? (skeletonAnchorSelectors[route.label] ?? []) : [];
  const criticalSelectors = viewportKind === "reflow" ? (criticalComponentSelectors[route.label] ?? []) : [];
  const expectsWorkspaceCanvas = ["workspace-home", "import", "roles", "profile-build", "profile-preview", "chat", "trace"].includes(route.label);
  for (const selector of [...anchorSelectors, ...criticalSelectors]) {
    await page
      .locator(selector)
      .first()
      .waitFor({ state: "attached", timeout: 15000 })
      .catch(() => undefined);
  }
  const dimensions = await page.evaluate(
    ({ anchors, criticals, expectsWorkspaceCanvas, routeLabel }: ViewportEvaluationInput) => {
      const scrollingElement = document.scrollingElement ?? document.documentElement;
      const main = document.querySelector("main[data-testid='app-shell-scroll-root']");
      const mainElement = main instanceof HTMLElement ? main : undefined;
      const documentScrollDeltaY = scrollingElement.scrollHeight - window.innerHeight;
      const documentScrollDeltaX = scrollingElement.scrollWidth - window.innerWidth;
      const mainScrollDeltaY = mainElement === undefined ? 0 : mainElement.scrollHeight - mainElement.clientHeight;
      const skeletonAnchorFailures: string[] = [];
      const canvasFailures: string[] = [];
      const canvas = document.querySelector<HTMLElement>("[data-page-width-mode]");
      if (expectsWorkspaceCanvas) {
        if (canvas === null) {
          canvasFailures.push("workspace canvas missing");
        } else if (canvas.dataset.pageWidthMode !== "workspace") {
          canvasFailures.push(`expected workspace canvas, received ${canvas.dataset.pageWidthMode ?? "missing"}`);
        } else if (mainElement !== undefined) {
          const canvasRect = canvas.getBoundingClientRect();
          const mainRect = mainElement.getBoundingClientRect();
          const mainStyle = getComputedStyle(mainElement);
          const availableMainWidth = mainElement.clientWidth - parseFloat(mainStyle.paddingLeft) - parseFloat(mainStyle.paddingRight);
          const expectedWidth = Math.min(availableMainWidth, 1800);
          if (Math.abs(canvasRect.width - expectedWidth) > 2) {
            canvasFailures.push(`canvas width=${Math.round(canvasRect.width)} expected=${Math.round(expectedWidth)}`);
          }
          if (availableMainWidth > 1800 && Math.abs(canvasRect.left - mainRect.left - parseFloat(mainStyle.paddingLeft) - (availableMainWidth - 1800) / 2) > 2) {
            canvasFailures.push("canvas is not centered inside the oversized main region");
          }
        }
      }
      for (const selector of anchors) {
        const anchor = document.querySelector(selector);
        if (anchor === null) {
          skeletonAnchorFailures.push(`${selector} (missing)`);
          continue;
        }
        const rect = anchor.getBoundingClientRect();
        if (rect.top < 0 || rect.left < 0 || rect.bottom > window.innerHeight || rect.right > window.innerWidth) {
          skeletonAnchorFailures.push(`${selector} (out of viewport: top=${Math.round(rect.top)} bottom=${Math.round(rect.bottom)})`);
        }
      }

      if (routeLabel === "chat") {
        const chatLayout = document.querySelector<HTMLElement>("[data-testid='chat-layout-grid']");
        const primarySelector = chatLayout?.dataset.chatPrimaryPanel === "conversation" ? "[data-testid='chat-composer']" : "[data-testid='chat-contacts-title']";
        const primary = document.querySelector(primarySelector);
        if (primary === null) {
          skeletonAnchorFailures.push(`${primarySelector} (missing)`);
        } else {
          const rect = primary.getBoundingClientRect();
          if (rect.top < 0 || rect.left < 0 || rect.bottom > window.innerHeight || rect.right > window.innerWidth) {
            skeletonAnchorFailures.push(`${primarySelector} (out of viewport: top=${Math.round(rect.top)} bottom=${Math.round(rect.bottom)})`);
          }
        }
      }
      // Reflow reachability: scroll each critical component into view, then confirm it is not horizontally
      // clipped and actually intersects the viewport (guards against overflow:hidden ancestors that fake a fit).
      const criticalComponentFailures: string[] = [];
      for (const selector of criticals) {
        const element = document.querySelector(selector);
        if (element === null) {
          criticalComponentFailures.push(`${selector} (missing)`);
          continue;
        }
        element.scrollIntoView({ block: "nearest", inline: "nearest" });
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          criticalComponentFailures.push(`${selector} (zero-size)`);
        } else if (rect.left < -1 || rect.right > window.innerWidth + 1) {
          criticalComponentFailures.push(`${selector} (horizontally clipped: left=${Math.round(rect.left)} right=${Math.round(rect.right)} innerWidth=${window.innerWidth})`);
        } else if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
          criticalComponentFailures.push(`${selector} (unreachable: top=${Math.round(rect.top)} bottom=${Math.round(rect.bottom)} innerHeight=${window.innerHeight})`);
        }
      }

      const chatLayout = document.querySelector<HTMLElement>("[data-testid='chat-layout-grid']");
      const chatConversation = document.querySelector<HTMLElement>("[data-testid='chat-conversation-panel']");
      if (routeLabel === "chat" && chatLayout !== null && chatConversation !== null) {
        const columns = getComputedStyle(chatLayout).gridTemplateColumns.trim().split(" ").filter(Boolean);
        if (columns.length >= 3 && chatConversation.getBoundingClientRect().width < 479) {
          canvasFailures.push(`chat core width=${Math.round(chatConversation.getBoundingClientRect().width)} in three-column layout`);
        }
      }

      return {
        canvasFailures,
        criticalComponentFailures,
        documentScrollDeltaX,
        documentScrollDeltaY,
        mainScrollDeltaY,
        skeletonAnchorFailures
      };
    },
    createViewportEvaluationInput(route, anchorSelectors, criticalSelectors, expectsWorkspaceCanvas)
  );

  return {
    ...dimensions,
    fitsCriticalComponents: dimensions.criticalComponentFailures.length === 0,
    fitsDocumentX: dimensions.documentScrollDeltaX <= 1,
    fitsDocumentY: !requireDocumentVerticalFit || dimensions.documentScrollDeltaY <= 1,
    fitsMainY: !requireMainVerticalFit || dimensions.mainScrollDeltaY <= 1,
    fitsSkeletonAnchors: dimensions.skeletonAnchorFailures.length === 0,
    label: route.label,
    path: route.path,
    viewport
  };
}

// Do not use top-level await: tsx's CJS output does not support it. Keep one active handle until the
// bootstrap continuation has published its summary and propagated the result; closing the last Playwright
// page can otherwise leave no active handle for that continuation to run.
const keepAlive = setInterval(() => undefined, 1_000);
void bootstrap()
  .catch((error: unknown) => {
    const bootstrapError = toError(error);
    process.exitCode = 1;
    writeSync(2, `${bootstrapError.stack ?? bootstrapError.message}\n`);
  })
  .finally(() => clearInterval(keepAlive));
