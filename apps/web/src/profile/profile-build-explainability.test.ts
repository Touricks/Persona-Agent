// Profile Build business-status presentation helper tests.
import { expect, test } from "vitest";
import {
  selectAgentRunSummary,
  selectSectionStatus,
  shouldPollProfileBuildRun,
  summarizeSectionStepProgress
} from "./profile-build-explainability";

test("polls only queued and running Profile Build business states", () => {
  expect(shouldPollProfileBuildRun("queued")).toBe(true);
  expect(shouldPollProfileBuildRun("running")).toBe(true);
  expect(shouldPollProfileBuildRun("completed")).toBe(false);
  expect(shouldPollProfileBuildRun("failed")).toBe(false);
});

test("reads only business step summaries without a Trace Console envelope", () => {
  expect(
    selectAgentRunSummary({
      agentRunSummary: { strategy: "fixed", rounds: 1, stopReason: "completed" }
    })
  ).toEqual({ strategy: "fixed", rounds: 1, stopReason: "completed" });
  expect(selectSectionStatus({ sectionStatus: "extracted" })).toBe("extracted");
  expect(summarizeSectionStepProgress([{ status: "succeeded" }, { status: "running" }])).toEqual({ completed: 1, total: 2 });
});
