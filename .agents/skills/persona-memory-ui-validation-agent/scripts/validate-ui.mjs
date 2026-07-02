#!/usr/bin/env node
/* global URL, console, document, fetch, getComputedStyle, MouseEvent, window */

import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const designDir = path.join(rootDir, "docs/reference/UI_design/project");
const reportPath = path.join(rootDir, "docs/audit/ui-visual-validation-report.md");
const outputDir = path.resolve(rootDir, process.env.UI_VALIDATION_OUTPUT_DIR ?? "apps/web/output/playwright/ui-visual-validation");
const appBaseUrl = (process.env.APP_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const viewport = parseViewport(process.env.UI_VALIDATION_VIEWPORT ?? "1728x972");
const deviceScaleFactor = Number(process.env.UI_VALIDATION_DEVICE_SCALE_FACTOR ?? "1");
const referencePort = Number(process.env.UI_VALIDATION_REFERENCE_PORT ?? "4187");
const referenceBaseUrl = `http://127.0.0.1:${referencePort}`;

const severityRank = {
  pass: 0,
  minor: 1,
  major: 2,
  blocker: 3
};

const severityLabel = {
  pass: "pass",
  minor: "Minor",
  major: "Major",
  blocker: "Blocker"
};

const recommendations = {
  background: "Align the app root gradient, glow placement, and deterministic star count/opacity with the Claude Design source.",
  brand: "Move brand/header geometry and typography to match the reference x/y, icon size, and lockup spacing.",
  hero: "Match the reference heading font size, line-height, weight, and top offset.",
  auth: "Match auth card width, height, padding, input/button stack spacing, border radius, and glow.",
  button: "Match button height, padding, radius, cyan fill, and shadow/glow values.",
  workspaceCard: "Match workspace card width, height, gap, avatar offset, metadata divider, and action treatment.",
  sidebar: "Match the 260px sidebar width, brand top offset, identity block, nav row height, and active nav treatment.",
  workspaceHome: "Match Workspace Home title/meta/orb/module-grid/activity vertical rhythm from the reference.",
  moduleCard: "Match module card width, height, padding, icon tile position, status chip placement, and grid gap.",
  activity: "Move and size the recent activity panel to match the reference first-viewport placement."
};

async function main() {
  assertDesignFiles();
  await mkdir(path.join(outputDir, "reference"), { recursive: true });
  await mkdir(path.join(outputDir, "actual"), { recursive: true });
  await mkdir(path.dirname(reportPath), { recursive: true });

  const server = await startDesignServer();
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    deviceScaleFactor,
    viewport
  });

  try {
    const workspace = await resolveWorkspace();
    const surfaceResults = [];

    surfaceResults.push(await validateLanding(context));
    surfaceResults.push(await validateWorkbench(context));
    surfaceResults.push(await validateWorkspaceHome(context, workspace));

    const report = renderReport(surfaceResults, workspace);
    await writeFile(reportPath, report, "utf8");
    console.log(`Wrote ${path.relative(rootDir, reportPath)}`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

function assertDesignFiles() {
  const required = [
    "PersonaMemory Landing.dc.html",
    "PersonaMemory Observatory.dc.html",
    "support.js"
  ];

  const missing = required.filter((fileName) => !existsSync(path.join(designDir, fileName)));
  if (missing.length > 0) {
    throw new Error(`Missing design source files under ${designDir}: ${missing.join(", ")}`);
  }
}

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const candidates = [
      process.env.PLAYWRIGHT_MODULE,
      process.env.CODEX_NODE_MODULES === undefined ? undefined : path.join(process.env.CODEX_NODE_MODULES, "playwright/index.mjs"),
      "/Users/carrick/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs"
    ].filter(Boolean);

    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return import(pathToFileURL(candidate).href);
      }
    }
  }

  throw new Error("Unable to load Playwright. Install it in the repo or set CODEX_NODE_MODULES/PLAYWRIGHT_MODULE.");
}

function parseViewport(value) {
  const match = value.match(/^(\d+)x(\d+)$/);
  if (!match) {
    throw new Error(`Invalid UI_VALIDATION_VIEWPORT "${value}". Expected widthxheight.`);
  }

  return {
    width: Number(match[1]),
    height: Number(match[2])
  };
}

async function startDesignServer() {
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", referenceBaseUrl);
      const requestedPath = decodeURIComponent(requestUrl.pathname);
      const fileName = requestedPath === "/" ? "PersonaMemory Landing.dc.html" : requestedPath.slice(1);
      const filePath = path.resolve(designDir, fileName);

      if (!filePath.startsWith(designDir)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
      }

      const body = await readFile(filePath);
      response.writeHead(200, { "content-type": contentType(filePath) });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(referencePort, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  return server;
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) {
    return "text/html; charset=utf-8";
  }
  if (filePath.endsWith(".js")) {
    return "text/javascript; charset=utf-8";
  }
  if (filePath.endsWith(".css")) {
    return "text/css; charset=utf-8";
  }
  if (filePath.endsWith(".png")) {
    return "image/png";
  }
  if (filePath.endsWith(".svg")) {
    return "image/svg+xml";
  }

  return "application/octet-stream";
}

async function resolveWorkspace() {
  if (process.env.WORKSPACE_ID !== undefined && process.env.WORKSPACE_ID.trim() !== "") {
    return { id: process.env.WORKSPACE_ID.trim(), displayName: process.env.WORKSPACE_ID.trim() };
  }

  const response = await fetch(`${appBaseUrl}/api/workspaces`);
  if (!response.ok) {
    throw new Error(`Unable to read ${appBaseUrl}/api/workspaces: ${response.status}`);
  }

  const body = await response.json();
  const workspaces = Array.isArray(body.workspaces) ? body.workspaces : [];
  if (workspaces.length === 0) {
    throw new Error("No real workspaces are available for Workspace Home validation.");
  }

  return workspaces
    .slice()
    .sort((left, right) => workspaceScore(right) - workspaceScore(left))[0];
}

function workspaceScore(workspace) {
  const counts = workspace.counts ?? {};
  return Number(counts.sourceDocumentCount ?? 0) + Number(counts.workspaceRoleCount ?? 0) + Number(counts.profileBuildRunCount ?? 0) + Number(counts.chatSessionCount ?? 0);
}

async function validateLanding(context) {
  const referencePage = await context.newPage();
  const actualPage = await context.newPage();

  try {
    await preparePage(referencePage, `${referenceBaseUrl}/PersonaMemory%20Landing.dc.html`);
    await preparePage(actualPage, `${appBaseUrl}/landing`);

    const referenceScreenshotPath = path.join(outputDir, "reference/landing-auth.png");
    const actualScreenshotPath = path.join(outputDir, "actual/landing-auth.png");
    await referencePage.screenshot({ path: referenceScreenshotPath, scale: "css" });
    await actualPage.screenshot({ path: actualScreenshotPath, scale: "css" });

    const rows = await compareElements(referencePage, actualPage, [
      elementSpec("background gradient and star field", { type: "background" }, { type: "background" }, recommendations.background),
      elementSpec("brand/header position", textSpec("PersonaMemory"), textSpec("PersonaMemory"), recommendations.brand),
      elementSpec("hero headline", textSpec("Turn conversations into living Persona Agents"), textSpec("Turn conversations into living Persona Agents"), recommendations.hero),
      elementSpec("auth card layout", textSpec("Sign up", { exact: true, climb: { minWidth: 320, minHeight: 320 } }), textSpec("Sign up", { exact: true, climb: { minWidth: 320, minHeight: 320 } }), recommendations.auth),
      elementSpec("email primary button", textSpec("Continue with Email", { climb: { minWidth: 300, minHeight: 34 } }), textSpec("Continue with Email", { climb: { minWidth: 300, minHeight: 34 } }), recommendations.button),
      elementSpec("feature card row", textSpec("Import conversations", { exact: true, climb: { minWidth: 190, minHeight: 120 } }), textSpec("Import conversations", { exact: true, climb: { minWidth: 190, minHeight: 120 } }), recommendations.workspaceCard)
    ]);

    return surfaceResult("Landing/Auth", referenceScreenshotPath, actualScreenshotPath, rows);
  } finally {
    await referencePage.close();
    await actualPage.close();
  }
}

async function validateWorkbench(context) {
  const referencePage = await context.newPage();
  const actualPage = await context.newPage();

  try {
    await preparePage(referencePage, `${referenceBaseUrl}/PersonaMemory%20Observatory.dc.html`);
    await preparePage(actualPage, `${appBaseUrl}/workbench`);

    const referenceScreenshotPath = path.join(outputDir, "reference/workbench.png");
    const actualScreenshotPath = path.join(outputDir, "actual/workbench.png");
    await referencePage.screenshot({ path: referenceScreenshotPath, scale: "css" });
    await actualPage.screenshot({ path: actualScreenshotPath, scale: "css" });

    const rows = await compareElements(referencePage, actualPage, [
      elementSpec("background gradient and star field", { type: "background" }, { type: "background" }, recommendations.background),
      elementSpec("brand/header position", textSpec("PersonaMemory"), textSpec("PersonaMemory"), recommendations.brand),
      elementSpec("Workbench heading", textSpec("Your workspaces"), textSpec("Your workspaces"), recommendations.hero),
      elementSpec("Select button", textSpec("Select", { climb: { minWidth: 60, minHeight: 34 } }), textSpec("Select", { climb: { minWidth: 60, minHeight: 34 } }), recommendations.button),
      elementSpec("New workspace button", textSpec("+ New workspace", { climb: { minWidth: 120, minHeight: 34 } }), textSpec("New workspace", { climb: { minWidth: 120, minHeight: 34 } }), recommendations.button),
      elementSpec("first workspace card", textSpec("Weekend Trail Crew", { climb: { minWidth: 250, minHeight: 140 } }), selectorSpec('[data-testid^="workspace-card-"]'), recommendations.workspaceCard)
    ]);

    return surfaceResult("Workbench", referenceScreenshotPath, actualScreenshotPath, rows);
  } finally {
    await referencePage.close();
    await actualPage.close();
  }
}

async function validateWorkspaceHome(context, workspace) {
  const referencePage = await context.newPage();
  const actualPage = await context.newPage();

  try {
    await preparePage(referencePage, `${referenceBaseUrl}/PersonaMemory%20Observatory.dc.html`);
    await openReferenceWorkspaceHome(referencePage);
    await preparePage(actualPage, `${appBaseUrl}/workspaces/${encodeURIComponent(workspace.id)}`);

    const referenceScreenshotPath = path.join(outputDir, "reference/workspace-home.png");
    const actualScreenshotPath = path.join(outputDir, "actual/workspace-home.png");
    await referencePage.screenshot({ path: referenceScreenshotPath, scale: "css" });
    await actualPage.screenshot({ path: actualScreenshotPath, scale: "css" });

    const actualTitle = workspace.displayName ?? "Workspace";
    const rows = await compareElements(referencePage, actualPage, [
      elementSpec("sidebar width and nav placement", textSpec("Back to Workbench", { climb: { minWidth: 240, minHeight: 700 } }), selectorSpec(".MuiDrawer-paper"), recommendations.sidebar),
      elementSpec("Workspace Home title/meta", textSpec("Weekend Trail Crew", { exact: true, nth: 2 }), textSpec(actualTitle, { exact: true, nth: 1 }), recommendations.workspaceHome),
      elementSpec("orbital workspace identity", textSpec("WT", { exact: true, climb: { minWidth: 100, minHeight: 100 } }), textSpec(initials(actualTitle), { exact: true, climb: { minWidth: 100, minHeight: 100 } }), recommendations.workspaceHome),
      elementSpec("module grid first card", textSpec("Bring in conversations from Feishu", { climb: { minWidth: 240, minHeight: 150 } }), selectorSpec('[data-testid="workspace-module-import"]'), recommendations.moduleCard),
      elementSpec("recent activity panel", textSpec("RECENT ACTIVITY", { climb: { minWidth: 650, minHeight: 110 } }), textSpec("Recent activity", { climb: { minWidth: 650, minHeight: 110 } }), recommendations.activity)
    ]);

    return surfaceResult("Workspace Home", referenceScreenshotPath, actualScreenshotPath, rows);
  } finally {
    await referencePage.close();
    await actualPage.close();
  }
}

async function preparePage(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    document.documentElement.style.zoom = "1";
  });
  await page.waitForTimeout(300);
}

async function openReferenceWorkspaceHome(page) {
  const card = page.getByText("Weekend Trail Crew", { exact: true }).first();
  if (await card.count()) {
    await card.click();
    await page.waitForTimeout(500);
  }

  const hasWorkspaceHome = await page.getByText("RECENT ACTIVITY", { exact: false }).count();
  if (hasWorkspaceHome === 0) {
    await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll("*"));
      const cardElement = candidates.find((element) => element.textContent?.includes("Weekend Trail Crew"));
      cardElement?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await page.waitForTimeout(500);
  }
}

function textSpec(text, options = {}) {
  return {
    type: "text",
    text,
    exact: options.exact ?? false,
    nth: options.nth ?? 0,
    climb: options.climb
  };
}

function selectorSpec(selector, options = {}) {
  return {
    type: "selector",
    selector,
    climb: options.climb
  };
}

function elementSpec(element, reference, actual, recommendedFix) {
  return {
    actual,
    element,
    recommendedFix,
    reference
  };
}

async function compareElements(referencePage, actualPage, specs) {
  const rows = [];
  for (const spec of specs) {
    const reference = await measure(referencePage, spec.reference);
    const actual = await measure(actualPage, spec.actual);
    rows.push(compareMeasurement(spec, reference, actual));
  }
  return rows;
}

async function measure(page, spec) {
  if (spec.type === "background") {
    return page.evaluate(() => {
      const bodyStyle = getComputedStyle(document.body);
      const rootStyle = getComputedStyle(document.documentElement);
      const starElements = Array.from(document.querySelectorAll("*")).filter((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const className = String(element.getAttribute("class") ?? "");
        return className.toLowerCase().includes("star") || (style.position === "absolute" && rect.width > 0 && rect.width <= 4 && rect.height > 0 && rect.height <= 4);
      });

      return {
        background: bodyStyle.background || rootStyle.background,
        backgroundImage: bodyStyle.backgroundImage || rootStyle.backgroundImage,
        display: "page",
        height: window.innerHeight,
        starCount: starElements.length,
        width: window.innerWidth,
        x: 0,
        y: 0
      };
    });
  }

  const locator = spec.type === "selector" ? page.locator(spec.selector).first() : page.getByText(spec.text, { exact: spec.exact }).nth(spec.nth ?? 0);
  const count = await locator.count();
  if (count === 0) {
    return { missing: true };
  }

  return locator.evaluate((element, climb) => {
    let measuredElement = element;
    const maxDepth = climb?.maxDepth ?? 8;
    for (let depth = 0; depth < maxDepth; depth += 1) {
      const rect = measuredElement.getBoundingClientRect();
      const widthOk = climb?.minWidth === undefined || rect.width >= climb.minWidth;
      const heightOk = climb?.minHeight === undefined || rect.height >= climb.minHeight;
      if (widthOk && heightOk) {
        break;
      }
      if (measuredElement.parentElement === null) {
        break;
      }
      measuredElement = measuredElement.parentElement;
    }

    const rect = measuredElement.getBoundingClientRect();
    const style = getComputedStyle(measuredElement);
    return {
      background: style.background,
      backgroundImage: style.backgroundImage,
      borderRadius: style.borderRadius,
      boxShadow: style.boxShadow,
      color: style.color,
      display: style.display,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      gap: style.gap,
      height: rect.height,
      lineHeight: style.lineHeight,
      padding: style.padding,
      text: measuredElement.textContent?.replace(/\s+/g, " ").trim().slice(0, 120) ?? "",
      width: rect.width,
      x: rect.x,
      y: rect.y
    };
  }, spec.climb ?? null);
}

function compareMeasurement(spec, reference, actual) {
  if (reference.missing || actual.missing) {
    return {
      actual,
      delta: "missing",
      element: spec.element,
      recommendedFix: spec.recommendedFix,
      reference,
      severity: "blocker"
    };
  }

  const deltas = {
    x: round(actual.x - reference.x),
    y: round(actual.y - reference.y),
    width: round(actual.width - reference.width),
    height: round(actual.height - reference.height),
    fontSize: numericStyleDelta(actual.fontSize, reference.fontSize),
    lineHeight: numericStyleDelta(actual.lineHeight, reference.lineHeight),
    borderRadius: numericStyleDelta(actual.borderRadius, reference.borderRadius),
    starCount: typeof actual.starCount === "number" && typeof reference.starCount === "number" ? actual.starCount - reference.starCount : undefined
  };

  const severity = classifyDeltas(deltas, reference, actual);
  return {
    actual,
    delta: deltas,
    element: spec.element,
    recommendedFix: spec.recommendedFix,
    reference,
    severity
  };
}

function numericStyleDelta(actualValue, referenceValue) {
  const actualNumber = parseFloat(String(actualValue ?? ""));
  const referenceNumber = parseFloat(String(referenceValue ?? ""));
  if (Number.isNaN(actualNumber) || Number.isNaN(referenceNumber)) {
    return undefined;
  }
  return round(actualNumber - referenceNumber);
}

function classifyDeltas(deltas, reference, actual) {
  const geometry = Math.max(Math.abs(deltas.x ?? 0), Math.abs(deltas.y ?? 0), Math.abs(deltas.width ?? 0), Math.abs(deltas.height ?? 0));
  const font = Math.max(Math.abs(deltas.fontSize ?? 0), Math.abs(deltas.lineHeight ?? 0));
  const radius = Math.abs(deltas.borderRadius ?? 0);
  const starDelta = Math.abs(deltas.starCount ?? 0);
  const heavyStyleMismatch = reference.background !== actual.background && reference.backgroundImage !== actual.backgroundImage && geometry > 20;

  if (geometry > 120 || font > 8 || radius > 18 || starDelta > 80) {
    return "major";
  }
  if (geometry > 32 || font > 2 || radius > 6 || starDelta > 20 || heavyStyleMismatch) {
    return "minor";
  }
  return "pass";
}

function surfaceResult(surface, referenceScreenshotPath, actualScreenshotPath, rows) {
  const maxSeverity = rows.reduce((current, row) => Math.max(current, severityRank[row.severity]), 0);
  const verdict = maxSeverity >= severityRank.blocker ? "fail" : maxSeverity >= severityRank.major ? "partial" : maxSeverity >= severityRank.minor ? "partial" : "pass";
  return {
    actualScreenshotPath,
    rows,
    referenceScreenshotPath,
    surface,
    verdict
  };
}

function renderReport(surfaceResults, workspace) {
  const allRows = surfaceResults.flatMap((surface) => surface.rows.map((row) => ({ ...row, surface: surface.surface })));
  const topFixes = topRecommendations(allRows);

  return `# PersonaMemory UI Visual Validation Report

Generated: ${new Date().toISOString()}

Validation source: current app compared directly against checked-in Claude Design HTML and local imports under \`docs/reference/UI_design/project/\`.

Viewport: ${viewport.width}x${viewport.height}
Device scale factor: ${deviceScaleFactor}
Actual app: ${appBaseUrl}
Workspace Home actual workspace: ${workspace.displayName ?? workspace.id} (\`${workspace.id}\`)

${surfaceResults.map(renderSurface).join("\n\n")}

## Top 10 Fixes For The Implementation Agent

${topFixes.map((fix, index) => `${index + 1}. ${fix}`).join("\n")}

## Non-Goals

- No backend changes proposed.
- No functionality judgement included.
- No comparison against prior memory or prior screenshots.
`;
}

function renderSurface(surface) {
  const missing = surface.rows.filter((row) => row.severity === "blocker");
  const cssMismatches = surface.rows.filter((row) => row.severity !== "pass" && row.severity !== "blocker");
  const reusedClosely = cssMismatches.length === 0 ? "Yes. The measured geometry and token values are close to the Claude Design source." : "Partial. The app reuses the same broad dark/glass/cyan vocabulary, but measured geometry and token deltas remain visible.";

  return `## ${surface.surface}

- Reference screenshot path: \`${path.relative(rootDir, surface.referenceScreenshotPath)}\`
- Actual screenshot path: \`${path.relative(rootDir, surface.actualScreenshotPath)}\`
- Surface verdict: **${surface.verdict}**

### Element Delta Table

| element | reference | actual | delta | severity | recommended fix |
| --- | --- | --- | --- | --- | --- |
${surface.rows.map(renderRow).join("\n")}

### Missing UI Sections

${missing.length === 0 ? "- None detected by the validator." : missing.map((row) => `- ${row.element}`).join("\n")}

### CSS/Token Mismatches

${cssMismatches.length === 0 ? "- None above threshold." : cssMismatches.map((row) => `- ${row.element}: ${formatDelta(row.delta)} (${severityLabel[row.severity]})`).join("\n")}

### Design CSS Reuse

- ${reusedClosely}`;
}

function renderRow(row) {
  return `| ${escapeCell(row.element)} | ${escapeCell(formatMeasurement(row.reference))} | ${escapeCell(formatMeasurement(row.actual))} | ${escapeCell(formatDelta(row.delta))} | ${severityLabel[row.severity]} | ${escapeCell(row.recommendedFix)} |`;
}

function formatMeasurement(measurement) {
  if (measurement.missing) {
    return "missing";
  }

  const geometry = `x=${round(measurement.x)}, y=${round(measurement.y)}, w=${round(measurement.width)}, h=${round(measurement.height)}`;
  const typography = measurement.fontSize ? `, fs=${measurement.fontSize}, fw=${measurement.fontWeight}, lh=${measurement.lineHeight}` : "";
  const radius = measurement.borderRadius ? `, radius=${measurement.borderRadius}` : "";
  const stars = typeof measurement.starCount === "number" ? `, stars=${measurement.starCount}` : "";
  return `${geometry}${typography}${radius}${stars}`;
}

function formatDelta(delta) {
  if (delta === "missing") {
    return "missing";
  }

  return Object.entries(delta)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");
}

function topRecommendations(rows) {
  const sorted = rows
    .filter((row) => row.severity !== "pass")
    .sort((left, right) => severityRank[right.severity] - severityRank[left.severity]);
  const fixes = [];

  for (const row of sorted) {
    const text = `[${severityLabel[row.severity]}] ${row.surface} - ${row.element}: ${row.recommendedFix}`;
    if (!fixes.includes(text)) {
      fixes.push(text);
    }
    if (fixes.length === 10) {
      break;
    }
  }

  while (fixes.length < 10) {
    fixes.push("Keep comparing future UI changes against the live Claude Design HTML using identical viewport and device scale settings.");
  }

  return fixes;
}

function initials(name) {
  const words = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const value = words.length >= 2 ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}` : String(name).slice(0, 2);
  return value.toUpperCase() || "PM";
}

function round(value) {
  return Math.round(Number(value) * 10) / 10;
}

function escapeCell(value) {
  return String(value).replace(/\|/g, "\\|").replace(/\n/g, " ");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
