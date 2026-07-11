// PageScrollShell render tests for the semantic page-canvas contract.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { PageScrollShell } from "./PageScrollShell";

test("default canvas is bounded", () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} screenLabel="Default">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).toContain('data-page-width-mode="bounded"');
});

test("legacy numeric maxWidth remains a bounded canvas", () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} maxWidth={960} screenLabel="Bounded">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).toContain('data-page-width-mode="bounded"');
});

test("workspace canvas emits its stable semantic marker", () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} screenLabel="Workspace" widthMode="workspace">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).toContain('data-page-width-mode="workspace"');
});

test('legacy maxWidth="none" maps to workspace while callers migrate', () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} maxWidth="none" screenLabel="Legacy workspace">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).toContain('data-page-width-mode="workspace"');
});
