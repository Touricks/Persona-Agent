import { expect, test } from "vitest";
import { createViewportFitSummary, serializeViewportFitSummary } from "./viewport-fit-report";

test("viewport report stays a compact checked/failures JSON shape", () => {
  expect(createViewportFitSummary(48, 0)).toEqual({ checked: 48, failures: 0 });
  expect(serializeViewportFitSummary(createViewportFitSummary(48, 0))).toBe('{"checked":48,"failures":0}\n');
});
