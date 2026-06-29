import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  providerSurfaceRegistry,
  validateEvaluationFixtureSet,
  validatePromptCandidateRecord,
  type EvaluationFixtureSet,
  type PromptCandidateRecord
} from "@persona-agent/provider-surface";

const fixtureSet = JSON.parse(
  readFileSync("specs/007-prompt-surface-migration/governance/fixture-sets/prompt-fixture-set-template.json", "utf8")
) as EvaluationFixtureSet;
const promptCandidate = JSON.parse(
  readFileSync("specs/007-prompt-surface-migration/governance/candidates/prompt-candidate-template.json", "utf8")
) as PromptCandidateRecord;

describe("prompt migration production drift boundary", () => {
  it("validates candidate experiments without mutating production registry entries", () => {
    const before = providerSurfaceRegistry.map((surface) => ({ ...surface }));

    expect(validateEvaluationFixtureSet(fixtureSet)).toEqual({ ok: true, issues: [] });
    expect(validatePromptCandidateRecord(promptCandidate, fixtureSet)).toEqual({ ok: true, issues: [] });

    expect(providerSurfaceRegistry.map((surface) => ({ ...surface }))).toEqual(before);
    expect(providerSurfaceRegistry.find((surface) => surface.id === "window_extraction.core")).toMatchObject({
      promptTemplateId: "window_extraction_core_v1",
      jsonSchemaId: "core_window_output_v1",
      status: "active"
    });
  });
});
