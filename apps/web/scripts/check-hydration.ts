// Browser hydration check for App Router pages, parameterized by language and route.
//
// Env:
//   PERSONA_WEB_BASE_URL   base URL of a running dev/prod server (default http://127.0.0.1:3000)
//   PERSONA_CHECK_LANG     en | zh   (default en) — injected as the pm_lang cookie before navigation
//   PERSONA_CHECK_ROUTE    workbench | landing (default workbench)
//   PERSONA_SIMULATE_HTML_EXTENSION_ATTR  "1" to simulate an extension mutating <html> pre-hydration
//
// The zh runs additionally assert `<html lang> === "zh"`, i.e. the server read the cookie and rendered
// the Chinese first frame directly (as opposed to the client switching after mount).
import { chromium, type ConsoleMessage, type Page } from "playwright";

type CheckLanguage = "en" | "zh";
type CheckRoute = "workbench" | "landing";

interface RouteExpectation {
  path: string;
  headings: Record<CheckLanguage, string>;
}

// Per-route landmark headings used to wait for a real first paint in each language.
const routeExpectations: Record<CheckRoute, RouteExpectation> = {
  workbench: { path: "/workbench", headings: { en: "Your workspaces", zh: "你的工作区" } },
  landing: { path: "/landing", headings: { en: "Turn conversations into living Persona Agents", zh: "把对话变成鲜活的 Persona 智能体" } }
};

interface HydrationCheckResult {
  bodyEmotionStyleCount: number;
  consoleMessages: string[];
  headEmotionStyleCount: number;
  htmlExtensionAttribute: string | null;
  htmlLang: string | null;
  hydrationMessages: string[];
  language: CheckLanguage;
  pageErrors: string[];
  route: CheckRoute;
  simulatedHtmlExtensionAttribute: boolean;
  url: string;
}

// Reads and normalizes the requested language from the environment.
function resolveLanguage(): CheckLanguage {
  return process.env.PERSONA_CHECK_LANG === "zh" ? "zh" : "en";
}

// Reads and normalizes the requested route from the environment.
function resolveRoute(): CheckRoute {
  return process.env.PERSONA_CHECK_ROUTE === "landing" ? "landing" : "workbench";
}

// Runs the no-extension browser check against the configured web base URL, language, and route.
async function main(): Promise<void> {
  const language = resolveLanguage();
  const route = resolveRoute();
  const expectation = routeExpectations[route];
  const base = process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000";
  const url = new URL(expectation.path, base).toString();
  const domain = new URL(base).hostname;
  const shouldSimulateHtmlExtensionAttribute = process.env.PERSONA_SIMULATE_HTML_EXTENSION_ATTR === "1";
  const browser = await chromium.launch({ args: ["--disable-extensions"], headless: true });
  const context = await browser.newContext();
  await context.addCookies([{ name: "pm_lang", value: language, domain, path: "/" }]);
  const page = await context.newPage();
  const consoleMessages: string[] = [];
  const pageErrors: string[] = [];

  if (shouldSimulateHtmlExtensionAttribute) {
    await installHtmlExtensionAttributeSimulation(page, expectation.path);
  }

  page.on("console", (message) => {
    consoleMessages.push(formatConsoleMessage(message));
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message || String(error));
  });

  try {
    await page.goto(url, { waitUntil: "networkidle" });
    // Wait on the route landmark in whichever language currently renders it. This gate proves SSR
    // hydration consistency and <html lang>, not translation completeness (the CJK/ratchet gates own
    // that), so it must pass even while a page body is still being migrated to zh.
    const headingPattern = new RegExp(`${escapeRegExp(expectation.headings.en)}|${escapeRegExp(expectation.headings.zh)}`);
    await page.getByRole("heading", { name: headingPattern }).first().waitFor();
    const result = await collectHydrationResult(page, {
      url,
      language,
      route,
      consoleMessages,
      pageErrors,
      simulatedHtmlExtensionAttribute: shouldSimulateHtmlExtensionAttribute
    });
    assertHydrationResult(result);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
}

// Simulates a browser extension mutating the html element before React hydrates.
async function installHtmlExtensionAttributeSimulation(page: Page, routePath: string): Promise<void> {
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.resourceType() !== "document" || new URL(request.url()).pathname !== routePath) {
      await route.continue();
      return;
    }

    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({
      response,
      body: body.replace("<html ", '<html data-immersive-translate-page-theme="light" ')
    });
  });
}

// Escapes a heading string so it can be safely embedded in the landmark-matching RegExp.
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Formats one browser console message without depending on browser-specific object previews.
function formatConsoleMessage(message: ConsoleMessage): string {
  return `${message.type()}: ${message.text()}`;
}

interface CollectHydrationResultOptions {
  url: string;
  language: CheckLanguage;
  route: CheckRoute;
  consoleMessages: readonly string[];
  pageErrors: readonly string[];
  simulatedHtmlExtensionAttribute: boolean;
}

// Collects hydration, language, and Emotion style placement evidence from the loaded page.
async function collectHydrationResult(page: Page, options: CollectHydrationResultOptions): Promise<HydrationCheckResult> {
  const allMessages = [...options.consoleMessages, ...options.pageErrors];

  return {
    bodyEmotionStyleCount: await page.locator("body style[data-emotion]").count(),
    consoleMessages: [...options.consoleMessages],
    headEmotionStyleCount: await page.locator("head style[data-emotion]").count(),
    htmlExtensionAttribute: await page.locator("html").getAttribute("data-immersive-translate-page-theme"),
    htmlLang: await page.locator("html").getAttribute("lang"),
    hydrationMessages: allMessages.filter(isHydrationMessage),
    language: options.language,
    pageErrors: [...options.pageErrors],
    route: options.route,
    simulatedHtmlExtensionAttribute: options.simulatedHtmlExtensionAttribute,
    url: options.url
  };
}

// Detects the React hydration errors called out in the Workbench Landing bug report.
function isHydrationMessage(message: string): boolean {
  return message.includes("Hydration failed") || message.includes("server rendered HTML didn't match the client");
}

// Fails the check when hydration errors, body-inserted Emotion styles, or a wrong <html lang> are found.
function assertHydrationResult(result: HydrationCheckResult): void {
  if (result.pageErrors.length > 0) {
    throw new Error(`Unexpected browser page errors:\n${result.pageErrors.join("\n")}`);
  }

  if (result.hydrationMessages.length > 0) {
    throw new Error(`Hydration mismatch detected:\n${result.hydrationMessages.join("\n")}`);
  }

  if (result.bodyEmotionStyleCount > 0) {
    throw new Error(`Expected Emotion styles in <head>, found ${result.bodyEmotionStyleCount} style tags in <body>.`);
  }

  if (result.language === "zh" && result.htmlLang !== "zh") {
    throw new Error(`Expected <html lang="zh"> for the zh cookie, found lang="${result.htmlLang ?? "(null)"}".`);
  }
}

void main();
