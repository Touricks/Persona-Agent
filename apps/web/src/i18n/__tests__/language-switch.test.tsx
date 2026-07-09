// Centralized bilingual-mechanism test (PRD §7 behavior gate). Component tests elsewhere assert the
// default English rendering; this one file is the single place that flips the shared instance to zh
// and proves representative Chinese chrome renders, so we don't double-assert in every component test.
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test } from "vitest";

import { AppShell } from "../../shell/AppShell";
import i18n from "../config";
import { LanguageSwitcher } from "../LanguageSwitcher";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

// Renders workspace-scope shell chrome, which exercises the sidebar nav, disclaimer, and switcher.
function renderWorkspaceShell(): string {
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <AppShell activeRoute="chat" workspaceDisplayName="Local Test Workspace" workspaceId="workspace_i18n_test">
        <main>content</main>
      </AppShell>
    </I18nextProvider>
  );
}

test("shell chrome renders English by default", () => {
  const html = renderWorkspaceShell();

  expect(html).toContain("Back to Workbench");
  expect(html).toContain("Persona Agents are source-grounded representations, not the real person.");
});

test("shell chrome renders Chinese after switching the shared instance to zh", async () => {
  await i18n.changeLanguage("zh");
  const html = renderWorkspaceShell();

  expect(html).toContain("返回工作台");
  expect(html).toContain("Persona 智能体是基于来源材料的呈现，并非真实本人。");
  expect(html).not.toContain("Back to Workbench");
});

test("language switcher offers the opposite language in each direction", async () => {
  const englishHtml = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <LanguageSwitcher />
    </I18nextProvider>
  );
  expect(englishHtml).toContain("中文");

  await i18n.changeLanguage("zh");
  const chineseHtml = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <LanguageSwitcher />
    </I18nextProvider>
  );
  expect(chineseHtml).toContain("English");
});
