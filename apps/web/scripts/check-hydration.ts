// Browser hydration check for the Workbench Landing App Router page.
import { chromium, type ConsoleMessage, type Page } from "playwright";

interface HydrationCheckResult {
  bodyEmotionStyleCount: number;
  consoleMessages: string[];
  headEmotionStyleCount: number;
  htmlExtensionAttribute: string | null;
  hydrationMessages: string[];
  pageErrors: string[];
  simulatedHtmlExtensionAttribute: boolean;
  url: string;
}

// Runs the no-extension browser check against the configured web base URL.
async function main(): Promise<void> {
  const url = new URL("/workbench", process.env.PERSONA_WEB_BASE_URL ?? "http://127.0.0.1:3000").toString();
  const shouldSimulateHtmlExtensionAttribute = process.env.PERSONA_SIMULATE_HTML_EXTENSION_ATTR === "1";
  const browser = await chromium.launch({ args: ["--disable-extensions"], headless: true });
  const page = await browser.newPage();
  const consoleMessages: string[] = [];
  const pageErrors: string[] = [];

  if (shouldSimulateHtmlExtensionAttribute) {
    await installHtmlExtensionAttributeSimulation(page);
  }

  page.on("console", (message) => {
    consoleMessages.push(formatConsoleMessage(message));
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message || String(error));
  });

  try {
    await page.goto(url, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Your workspaces" }).waitFor();
    const result = await collectHydrationResult(page, url, consoleMessages, pageErrors, shouldSimulateHtmlExtensionAttribute);
    assertHydrationResult(result);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
}

// Simulates a browser extension mutating the html element before React hydrates.
async function installHtmlExtensionAttributeSimulation(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.resourceType() !== "document" || new URL(request.url()).pathname !== "/workbench") {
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

// Formats one browser console message without depending on browser-specific object previews.
function formatConsoleMessage(message: ConsoleMessage): string {
  return `${message.type()}: ${message.text()}`;
}

// Collects hydration and Emotion style placement evidence from the loaded page.
async function collectHydrationResult(
  page: Page,
  url: string,
  consoleMessages: readonly string[],
  pageErrors: readonly string[],
  simulatedHtmlExtensionAttribute: boolean
): Promise<HydrationCheckResult> {
  const allMessages = [...consoleMessages, ...pageErrors];

  return {
    bodyEmotionStyleCount: await page.locator("body style[data-emotion]").count(),
    consoleMessages: [...consoleMessages],
    headEmotionStyleCount: await page.locator("head style[data-emotion]").count(),
    htmlExtensionAttribute: await page.locator("html").getAttribute("data-immersive-translate-page-theme"),
    hydrationMessages: allMessages.filter(isHydrationMessage),
    pageErrors: [...pageErrors],
    simulatedHtmlExtensionAttribute,
    url
  };
}

// Detects the React hydration errors called out in the Workbench Landing bug report.
function isHydrationMessage(message: string): boolean {
  return message.includes("Hydration failed") || message.includes("server rendered HTML didn't match the client");
}

// Fails the check when hydration errors or body-inserted Emotion styles are found.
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
}

void main();
