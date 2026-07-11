import { describe, expect, test } from "vitest";
import { createViewportEvaluationInput } from "./viewport-fit-input";

describe("createViewportEvaluationInput", () => {
  test("serializes the route label for code executed in the browser realm", () => {
    expect(createViewportEvaluationInput({ label: "chat" }, ["#message"], ["#memory"], true)).toEqual({
      anchors: ["#message"],
      criticals: ["#memory"],
      expectsWorkspaceCanvas: true,
      routeLabel: "chat"
    });
  });
});
