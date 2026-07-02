// Render tests for the collapse-to-newest list section and its draggable expand dialog.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { DraggableDialog } from "./DraggableDialog";
import { ExpandableListSection } from "./ExpandableListSection";

test("expandable list section shows the newest item, count, and expand action collapsed", () => {
  const html = renderToStaticMarkup(
    <ExpandableListSection count={4} dialogTitle="All sources" latest={<div>newest source item</div>}>
      <div>full source list</div>
    </ExpandableListSection>
  );

  expect(html).toContain("newest source item");
  expect(html).toContain("4 total");
  expect(html).toContain("Expand");
  expect(html).not.toContain("full source list");
});

test("expandable list section hides the expand action for single-item lists", () => {
  const html = renderToStaticMarkup(
    <ExpandableListSection count={1} dialogTitle="All sources" latest={<div>only item</div>}>
      <div>full source list</div>
    </ExpandableListSection>
  );

  expect(html).toContain("only item");
  expect(html).not.toContain("Expand");
});

test("expandable list section renders the full list inside the dialog when expanded", () => {
  const html = renderToStaticMarkup(
    <ExpandableListSection
      count={4}
      dialogTitle="All sources"
      disablePortalForServerRender
      initialExpanded
      latest={<div>newest source item</div>}
    >
      <div>full source list</div>
    </ExpandableListSection>
  );

  expect(html).toContain("All sources");
  expect(html).toContain("full source list");
});

test("draggable dialog renders title and children when open without a portal", () => {
  const html = renderToStaticMarkup(
    <DraggableDialog disablePortalForServerRender onClose={() => undefined} open title="Expanded view">
      <div>dialog body content</div>
    </DraggableDialog>
  );

  expect(html).toContain("Expanded view");
  expect(html).toContain("dialog body content");
});

test("draggable dialog renders nothing when closed", () => {
  const html = renderToStaticMarkup(
    <DraggableDialog disablePortalForServerRender onClose={() => undefined} open={false} title="Expanded view">
      <div>dialog body content</div>
    </DraggableDialog>
  );

  expect(html).not.toContain("dialog body content");
});
