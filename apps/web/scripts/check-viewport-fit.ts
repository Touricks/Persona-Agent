// Browser viewport-fit check for PersonaMemory Observatory routes.
import { chromium, type Page } from "playwright";

interface ViewportFitRoute {
  label: string;
  path: string;
}

interface ViewportFitResult {
  documentScrollDeltaX: number;
  documentScrollDeltaY: number;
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
  // Five-domain and build-scope cards live inside the internally scrolling grid columns once a
  // persisted run exists, so the skeleton anchors are the four section entries above the fold.
  "profile-build": [
    "[data-testid='build-readiness-title']",
    "[data-testid='build-scope-strip-title']",
    "[data-testid='build-timeline-title']",
    "[data-testid='build-run-title']"
  ],
  "profile-preview": [
    "[data-testid='preview-target-selector-title']",
    "#topic-memory-header",
    "[data-testid='preview-version-timeline-title']",
    "[data-testid='preview-read-model-title']"
  ],
  chat: ["[data-testid='chat-contacts-title']", "#persona-chat-message", "[data-testid='chat-memory-context-title']"]
};

interface WorkspaceCatalogResponse {
  workspaces?: Array<{ id?: unknown }>;
}

const desktopViewports = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 }
] as const;
const mobileHorizontalViewport = { width: 390, height: 844 } as const;

// Runs viewport-fit assertions against the configured web base URL.
async function main(): Promise<void> {
  const baseUrl = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
  const workspaceId = process.env.PERSONA_CHECK_WORKSPACE_ID ?? (await discoverWorkspaceId(baseUrl));
  const routes = buildViewportRoutes(workspaceId);
  const requireMainVerticalFit = process.env.PERSONA_CHECK_MAIN_SCROLL === "1";
  const browser = await chromium.launch({ args: ["--disable-extensions"], headless: true });
  const results: ViewportFitResult[] = [];

  try {
    for (const route of routes) {
      for (const viewport of desktopViewports) {
        const page = await browser.newPage({ viewport });
        try {
          results.push(await checkRouteViewport(page, baseUrl, route, `${viewport.width}x${viewport.height}`, true, requireMainVerticalFit));
        } finally {
          await page.close();
        }
      }

      const mobilePage = await browser.newPage({ viewport: mobileHorizontalViewport });
      try {
        results.push(await checkRouteViewport(mobilePage, baseUrl, route, `${mobileHorizontalViewport.width}x${mobileHorizontalViewport.height}`, false, false));
      } finally {
        await mobilePage.close();
      }
    }
  } finally {
    await browser.close();
  }

  const failures = results.filter(
    (result) => !result.fitsDocumentX || !result.fitsDocumentY || !result.fitsMainY || !result.fitsSkeletonAnchors
  );
  console.log(JSON.stringify({ checked: results.length, failures: failures.length, results }, null, 2));
  if (failures.length > 0) {
    throw new Error(`Viewport fit failed for ${failures.length} route/viewport combinations.`);
  }
}

// Discovers a real workspace id from the same-origin catalog when the caller did not provide one.
async function discoverWorkspaceId(baseUrl: string): Promise<string | undefined> {
  try {
    const response = await fetch(new URL("/api/workspaces", baseUrl));
    if (!response.ok) {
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

// Opens one route and measures document and shell scroll extents.
async function checkRouteViewport(
  page: Page,
  baseUrl: string,
  route: ViewportFitRoute,
  viewport: string,
  requireDocumentVerticalFit: boolean,
  requireMainVerticalFit: boolean
): Promise<ViewportFitResult> {
  const url = new URL(route.path, baseUrl).toString();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("main[data-testid='app-shell-scroll-root']").waitFor({ timeout: 10000 });
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => undefined);

  const anchorSelectors = requireDocumentVerticalFit ? (skeletonAnchorSelectors[route.label] ?? []) : [];
  for (const selector of anchorSelectors) {
    await page
      .locator(selector)
      .first()
      .waitFor({ state: "attached", timeout: 15000 })
      .catch(() => undefined);
  }
  const dimensions = await page.evaluate((selectors: string[]) => {
    const scrollingElement = document.scrollingElement ?? document.documentElement;
    const main = document.querySelector("main[data-testid='app-shell-scroll-root']");
    const mainElement = main instanceof HTMLElement ? main : undefined;
    const documentScrollDeltaY = scrollingElement.scrollHeight - window.innerHeight;
    const documentScrollDeltaX = scrollingElement.scrollWidth - window.innerWidth;
    const mainScrollDeltaY = mainElement === undefined ? 0 : mainElement.scrollHeight - mainElement.clientHeight;
    const skeletonAnchorFailures: string[] = [];
    for (const selector of selectors) {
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

    return {
      documentScrollDeltaX,
      documentScrollDeltaY,
      mainScrollDeltaY,
      skeletonAnchorFailures
    };
  }, anchorSelectors);

  return {
    ...dimensions,
    fitsDocumentX: dimensions.documentScrollDeltaX <= 1,
    fitsDocumentY: !requireDocumentVerticalFit || dimensions.documentScrollDeltaY <= 1,
    fitsMainY: !requireMainVerticalFit || dimensions.mainScrollDeltaY <= 1,
    fitsSkeletonAnchors: dimensions.skeletonAnchorFailures.length === 0,
    label: route.label,
    path: route.path,
    viewport
  };
}

void main();
