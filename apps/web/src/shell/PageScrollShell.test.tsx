// PageScrollShell render tests for the fluid (maxWidth="none") opt-in seam.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { PageScrollShell } from "./PageScrollShell";

test("default maxWidth omits the fluid layout marker", () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} screenLabel="Default">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).not.toContain("data-fluid");
});

test("numeric maxWidth omits the fluid layout marker", () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} maxWidth={960} screenLabel="Bounded">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).not.toContain("data-fluid");
});

test('maxWidth="none" emits the fluid layout marker', () => {
  const html = renderToStaticMarkup(
    <PageScrollShell header={<h1>Header</h1>} maxWidth="none" screenLabel="Fluid">
      <div>Body</div>
    </PageScrollShell>
  );

  expect(html).toContain('data-fluid="true"');
});
