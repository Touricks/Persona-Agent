// Independent reflow-acceptance verifier for overflow-reflow-0707.
//
// DELIBERATELY does NOT import apps/web/scripts/check-viewport-fit.ts. Slice A of the fix has the
// implementer edit that script, so trusting it for acceptance would let the party under review write
// its own exam. This file re-measures the same per-viewport reflow invariants with its own logic and
// is stricter (main-scroll enforced unconditionally; trace detail scroll-to-bottom exercised directly).
//
// Lives in apps/web/scripts (not the task's eval/ dir) so `playwright` resolves from apps/web/node_modules
// like its sibling check-*.ts scripts; the acceptance matrix/spec that drives it is
// docs/logs/tasks/overflow-reflow-0707/eval/README.md.
//
// Env (reuses the canonical PERSONA_CHECK_* names so acceptance shares creds/workspace with the sibling
// scripts, while keeping independent measurement):
//   PERSONA_WEB_BASE_URL       default http://127.0.0.1:3000
//   PERSONA_CHECK_EMAIL        default f36meng@gmail.com   (test user, CLAUDE.md)
//   PERSONA_CHECK_PASSWORD     default hm06050821
//   PERSONA_CHECK_WORKSPACE_ID optional; discovered from /api/workspaces when absent
//
// Run:  PERSONA_CHECK_WORKSPACE_ID=<id> pnpm --filter web viewport:accept
//
// Exit code is non-zero when any acceptance component fails. JSON verdict is printed to stdout.

import { chromium, type BrowserContext, type Page } from "playwright";

interface Viewport {
  height: number;
  width: number;
}

interface RouteSpec {
  // Anchors: must be FULLY inside the viewport on desktop with no scrolling (skeleton "first-screen" rule).
  anchors: string[];
  // Critical: must be scrollable-into-view at 320px (reflow reachability).
  critical: string[];
  label: string;
  path: (workspaceId: string) => string;
  // Trace-only: the bounded-scroll detail pane whose bottom must be reachable when it overflows.
  detailPane?: string;
  timelinePane?: string;
}

interface ComponentResult {
  component: string;
  documentScrollDeltaX: number;
  documentScrollDeltaY: number;
  failures: string[];
  kind: "desktop" | "reflow";
  label: string;
  mainScrollDeltaY: number;
  pass: boolean;
  traceDetail: TraceDetailProbe | undefined;
  viewport: string;
}

interface TraceDetailProbe {
  maxScrollDelta: number;
  overflowed: boolean;
  reachedBottom: boolean;
}

const BASE_URL = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
const MAIN_SELECTOR = "main[data-testid='app-shell-scroll-root']";
const DESKTOP_VIEWPORTS: readonly Viewport[] = [
  { height: 900, width: 1440 },
  { height: 800, width: 1280 }
] as const;
const REFLOW_VIEWPORT: Viewport = { height: 900, width: 320 };

const ROUTE_SPECS: RouteSpec[] = [
  {
    anchors: ["[data-testid='workspace-home-title']", "[data-testid='workspace-home-module-grid']"],
    critical: ["[data-testid='workspace-home-module-grid']", "[data-testid='workspace-home-activity']"],
    label: "workspace-home",
    path: (workspaceId) => `/workspaces/${encodeURIComponent(workspaceId)}`
  },
  {
    anchors: ["[data-testid='trace-console-title']"],
    critical: ["[data-testid='trace-detail-pane']", "[data-testid='trace-timeline-pane']"],
    detailPane: "[data-testid='trace-detail-pane']",
    label: "trace",
    path: (workspaceId) => `/workspaces/${encodeURIComponent(workspaceId)}/trace`,
    timelinePane: "[data-testid='trace-timeline-pane']"
  }
];

// Maps a (route,kind) pair to the acceptance-matrix component id(s) in eval/README.md.
function componentId(label: string, kind: "desktop" | "reflow"): string {
  if (label === "trace") {
    return kind === "desktop" ? "AC-B1/AC-B3" : "AC-B2";
  }
  if (label === "workspace-home") {
    return kind === "desktop" ? "AC-C1" : "AC-C2";
  }

  return `${label}:${kind}`;
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ args: ["--disable-extensions"], headless: true });
  const context = await browser.newContext();
  const results: ComponentResult[] = [];

  try {
    await authenticate(context);
    const workspaceId = process.env.PERSONA_CHECK_WORKSPACE_ID ?? (await discoverWorkspaceId(context));
    if (workspaceId === undefined) {
      throw new Error("No workspace id: set PERSONA_CHECK_WORKSPACE_ID or ensure /api/workspaces returns one after login.");
    }

    for (const spec of ROUTE_SPECS) {
      for (const viewport of DESKTOP_VIEWPORTS) {
        results.push(await runDesktop(context, spec, workspaceId, viewport));
      }
      results.push(await runReflow(context, spec, workspaceId));
    }
  } finally {
    await context.close();
    await browser.close();
  }

  const failures = results.filter((result) => !result.pass);
  console.log(JSON.stringify({ base: BASE_URL, checked: results.length, failures: failures.length, results }, null, 2));
  if (failures.length > 0) {
    throw new Error(`Reflow acceptance failed for ${failures.length} component(s): ${failures.map((f) => `${f.component}@${f.viewport}`).join(", ")}`);
  }
}

// Signs the shared context into the test account so workspace-scoped routes render real read models.
async function authenticate(context: BrowserContext): Promise<void> {
  const email = process.env.PERSONA_CHECK_EMAIL ?? "f36meng@gmail.com";
  const password = process.env.PERSONA_CHECK_PASSWORD ?? "hm06050821";
  const response = await context.request.post(new URL("/api/auth/login", BASE_URL).toString(), { data: { email, password } });
  if (!response.ok()) {
    throw new Error(`Login failed with ${response.status()}: ${(await response.text()).slice(0, 200)}`);
  }
}

// Discovers a real workspace id from the same-origin catalog when the caller did not provide one.
async function discoverWorkspaceId(context: BrowserContext): Promise<string | undefined> {
  try {
    const response = await context.request.get(new URL("/api/workspaces", BASE_URL).toString());
    if (!response.ok()) {
      return undefined;
    }
    const body = (await response.json()) as { workspaces?: Array<{ id?: unknown }> };
    const id = body.workspaces?.find((workspace) => typeof workspace.id === "string")?.id;

    return typeof id === "string" ? id : undefined;
  } catch {
    return undefined;
  }
}

// Desktop acceptance: document does not scroll, <main> does not scroll, skeleton anchors first-screen,
// and (trace only) the detail pane can reach its bottom when it overflows.
async function runDesktop(context: BrowserContext, spec: RouteSpec, workspaceId: string, viewport: Viewport): Promise<ComponentResult> {
  const page = await openRoute(context, spec, workspaceId, viewport);
  const failures: string[] = [];
  let traceDetail: TraceDetailProbe | undefined;

  try {
    await waitForSelectors(page, spec.anchors);
    const scroll = await measureScroll(page);
    if (scroll.documentScrollDeltaX > 1) {
      failures.push(`document scrolls horizontally (deltaX=${scroll.documentScrollDeltaX})`);
    }
    if (scroll.documentScrollDeltaY > 1) {
      failures.push(`document scrolls vertically (deltaY=${scroll.documentScrollDeltaY})`);
    }
    if (scroll.mainScrollDeltaY > 1) {
      failures.push(`<main> scrolls vertically (mainScrollDeltaY=${scroll.mainScrollDeltaY}) — inner pane must scroll, not main`);
    }
    failures.push(...(await anchorFailures(page, spec.anchors)));

    if (spec.detailPane !== undefined) {
      traceDetail = await probeTraceDetailReachable(page, spec);
      if (traceDetail.overflowed && !traceDetail.reachedBottom) {
        failures.push(`trace detail pane overflows but cannot scroll to bottom (sticky trap; maxScrollDelta=${traceDetail.maxScrollDelta})`);
      }
    }

    return {
      component: componentId(spec.label, "desktop"),
      documentScrollDeltaX: scroll.documentScrollDeltaX,
      documentScrollDeltaY: scroll.documentScrollDeltaY,
      failures,
      kind: "desktop",
      label: spec.label,
      mainScrollDeltaY: scroll.mainScrollDeltaY,
      pass: failures.length === 0,
      traceDetail,
      viewport: `${viewport.width}x${viewport.height}`
    };
  } finally {
    await page.close();
  }
}

// Reflow acceptance (320px): no horizontal scroll and every critical component reachable by scrolling.
// Vertical document scroll is allowed and NOT asserted here.
async function runReflow(context: BrowserContext, spec: RouteSpec, workspaceId: string): Promise<ComponentResult> {
  const page = await openRoute(context, spec, workspaceId, REFLOW_VIEWPORT);
  const failures: string[] = [];

  try {
    await waitForSelectors(page, spec.critical);
    const scroll = await measureScroll(page);
    if (scroll.documentScrollDeltaX > 1) {
      failures.push(`document scrolls horizontally at 320px (deltaX=${scroll.documentScrollDeltaX}) — two-dimensional scroll / reflow failure`);
    }
    failures.push(...(await criticalReachableFailures(page, spec.critical)));

    return {
      component: componentId(spec.label, "reflow"),
      documentScrollDeltaX: scroll.documentScrollDeltaX,
      documentScrollDeltaY: scroll.documentScrollDeltaY,
      failures,
      kind: "reflow",
      label: spec.label,
      mainScrollDeltaY: scroll.mainScrollDeltaY,
      pass: failures.length === 0,
      traceDetail: undefined,
      viewport: `${REFLOW_VIEWPORT.width}x${REFLOW_VIEWPORT.height}`
    };
  } finally {
    await page.close();
  }
}

async function openRoute(context: BrowserContext, spec: RouteSpec, workspaceId: string, viewport: Viewport): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await page.goto(new URL(spec.path(workspaceId), BASE_URL).toString(), { waitUntil: "domcontentloaded" });
  await page.locator(MAIN_SELECTOR).waitFor({ timeout: 10000 }).catch(() => undefined);
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => undefined);

  return page;
}

async function waitForSelectors(page: Page, selectors: string[]): Promise<void> {
  for (const selector of selectors) {
    await page.locator(selector).first().waitFor({ state: "attached", timeout: 15000 }).catch(() => undefined);
  }
}

async function measureScroll(page: Page): Promise<{ documentScrollDeltaX: number; documentScrollDeltaY: number; mainScrollDeltaY: number }> {
  return page.evaluate((mainSelector: string) => {
    const scrollingElement = document.scrollingElement ?? document.documentElement;
    const main = document.querySelector(mainSelector);
    const mainElement = main instanceof HTMLElement ? main : undefined;

    return {
      documentScrollDeltaX: scrollingElement.scrollWidth - window.innerWidth,
      documentScrollDeltaY: scrollingElement.scrollHeight - window.innerHeight,
      mainScrollDeltaY: mainElement === undefined ? 0 : mainElement.scrollHeight - mainElement.clientHeight
    };
  }, MAIN_SELECTOR);
}

// Desktop anchor rule: element present and fully within the viewport box (no scroll needed to see it).
async function anchorFailures(page: Page, selectors: string[]): Promise<string[]> {
  return page.evaluate((sels: string[]) => {
    const out: string[] = [];
    for (const selector of sels) {
      const el = document.querySelector(selector);
      if (el === null) {
        out.push(`${selector} (missing)`);
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.top < -1 || rect.left < -1 || rect.bottom > window.innerHeight + 1 || rect.right > window.innerWidth + 1) {
        out.push(`${selector} (not first-screen: top=${Math.round(rect.top)} bottom=${Math.round(rect.bottom)})`);
      }
    }

    return out;
  }, selectors);
}

// Reflow reachability: after scrollIntoView the element must occupy visible area intersecting the viewport.
async function criticalReachableFailures(page: Page, selectors: string[]): Promise<string[]> {
  const failures: string[] = [];
  for (const selector of selectors) {
    const failure = await page.evaluate((sel: string) => {
      const el = document.querySelector(sel);
      if (el === null) {
        return `${sel} (missing)`;
      }
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const rect = el.getBoundingClientRect();
      const visible = rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0 && rect.left < window.innerWidth && rect.right > 0;

      return visible ? null : `${sel} (not reachable after scrollIntoView: rect=${Math.round(rect.width)}x${Math.round(rect.height)} top=${Math.round(rect.top)})`;
    }, selector);
    if (typeof failure === "string") {
      failures.push(failure);
    }
  }

  return failures;
}

// Exercises the trace detail column: clicks each selectable timeline event (best-effort), tracks the tallest
// resulting detail pane, and asserts that when the pane overflows it can be scrolled to its bottom.
// Under the sticky trap the pane is not a scroll container, so scrollTop stays 0 -> reachedBottom=false.
async function probeTraceDetailReachable(page: Page, spec: RouteSpec): Promise<TraceDetailProbe> {
  const detailPane = spec.detailPane;
  const timelinePane = spec.timelinePane;
  if (detailPane === undefined) {
    return { maxScrollDelta: 0, overflowed: false, reachedBottom: true };
  }

  // Best-effort: click through the directly-clickable timeline event buttons to surface a tall detail.
  if (timelinePane !== undefined) {
    const buttons = page.locator(`${timelinePane} button`);
    const count = await buttons.count().catch(() => 0);
    for (let index = 0; index < Math.min(count, 12); index += 1) {
      await buttons.nth(index).click({ timeout: 2000 }).catch(() => undefined);
    }
  }

  return page.evaluate((sel: string) => {
    const el = document.querySelector(sel);
    if (!(el instanceof HTMLElement)) {
      return { maxScrollDelta: 0, overflowed: false, reachedBottom: true };
    }
    const delta = el.scrollHeight - el.clientHeight;
    if (delta <= 2) {
      return { maxScrollDelta: delta, overflowed: false, reachedBottom: true };
    }
    el.scrollTop = el.scrollHeight;
    const reached = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;

    return { maxScrollDelta: delta, overflowed: true, reachedBottom: reached };
  }, detailPane);
}

void main();
