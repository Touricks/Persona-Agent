import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  memoryPatchSchema,
  personalityDimensionSetSchema,
  personalitySignalInputSchema
} from "@persona-agent/contracts";

interface PersonalityMemoryFixture {
  minimumTranscriptTurnsPerCase: number;
  cases: Array<{
    id: string;
    transcriptFile: string;
    selectedDimensionSet: string;
    workspace: {
      assumptionLabel: string;
      evidenceOverrideAllowed: boolean;
    };
    evidenceSpans: Array<{ id: string; quote: string }>;
    observableDimensionSignals: unknown[];
    expectedMemoryPatchEntries: unknown[];
    comparativeAdviceTargets: unknown[];
  }>;
}

const fixtureRoot = "reference/test_example";

describe("personality memory extraction fixtures", () => {
  it("keeps career interview fixtures source-linked and dimension-indexable", () => {
    const fixture = JSON.parse(
      readFileSync(join(fixtureRoot, "personality-memory-index-cases.json"), "utf8")
    ) as PersonalityMemoryFixture;

    for (const testCase of fixture.cases) {
      const transcript = readFileSync(join(fixtureRoot, testCase.transcriptFile), "utf8");
      const turnCount = [...transcript.matchAll(/^.+\s+\d{2}:\d{2}$/gm)].length;
      expect(turnCount, testCase.id).toBeGreaterThanOrEqual(fixture.minimumTranscriptTurnsPerCase);
      expect(testCase.workspace.assumptionLabel).toBe("user_provided_assumption");
      expect(testCase.workspace.evidenceOverrideAllowed).toBe(false);
      expect(personalityDimensionSetSchema.parse(testCase.selectedDimensionSet)).toBe(testCase.selectedDimensionSet);

      for (const span of testCase.evidenceSpans) {
        expect(transcript, `${testCase.id}:${span.id}`).toContain(span.quote);
      }

      for (const signal of testCase.observableDimensionSignals) {
        expect(
          personalitySignalInputSchema.parse({
            workspaceId: "ws_fixture",
            subjectRole: "ideal_role",
            source: "fixture_expected",
            counterEvidenceSpanIds: [],
            ...signal
          })
        ).toBeTruthy();
      }
      expect(testCase.observableDimensionSignals.length).toBeGreaterThan(0);
      expect(testCase.comparativeAdviceTargets.length).toBeGreaterThan(0);

      const memoryPatch = memoryPatchSchema.parse({
        entries: testCase.expectedMemoryPatchEntries.map((entry) => {
          const { evidenceSpanIds: _evidenceSpanIds, ...memoryEntry } = entry as Record<string, unknown>;
          return {
            workspaceId: "ws_fixture",
            status: "active",
            ...memoryEntry
          };
        })
      });
      expect(memoryPatch.entries.every((entry) => entry.sourceRefs.length > 0)).toBe(true);
      expect(memoryPatch.entries.every((entry) => entry.graphHints.some((hint) => hint.startsWith("dimension:")))).toBe(true);
    }
  });
});
