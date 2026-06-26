import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

interface SelfAssessmentFixture {
  dimensionBlueprint: {
    mbtiAxes: string[];
    oceanAxes: string[];
    coreQuestionCount: number;
    maxAdaptiveFollowUps: number;
  };
  cases: Array<{
    id: string;
    transcriptFile: string;
    evidenceSpans: Array<{ id: string; quote: string }>;
    generatedQuestions: Array<{
      id: string;
      kind: "core" | "adaptive_follow_up";
      dimension: string;
      contextEvidenceSpanIds: string[];
    }>;
    userAnswers: Array<{ questionId: string; answer: string }>;
    answerDerivedSignals: Array<{
      dimension: string;
      sourceQuestionIds: string[];
      evidenceSpanIds: string[];
      confidence: number;
    }>;
    finalProfileResult: {
      mbtiType: string;
      mbtiAxes: Record<string, DimensionResult>;
      oceanScores: Record<string, DimensionResult & { score: number }>;
      nonClinicalBoundary: string;
    };
    negativeAssertions: string[];
  }>;
}

interface DimensionResult {
  confidence: number;
  evidenceSummary: string;
  counterEvidenceSummary: string;
}

const fixtureRoot = "reference/test_example";
const expectedQuestionDimensions = [
  "MBTI_EI",
  "MBTI_SN",
  "MBTI_TF",
  "MBTI_JP",
  "OCEAN_openness",
  "OCEAN_conscientiousness",
  "OCEAN_extraversion",
  "OCEAN_agreeableness",
  "OCEAN_neuroticism"
];

describe("personality self-assessment fixtures", () => {
  it("keeps personalized assessment cases grounded, covered, and non-clinical", () => {
    const fixture = JSON.parse(
      readFileSync(join(fixtureRoot, "self-assessment-personality-cases.json"), "utf8")
    ) as SelfAssessmentFixture;

    expect(fixture.dimensionBlueprint.coreQuestionCount).toBe(9);
    expect(fixture.dimensionBlueprint.maxAdaptiveFollowUps).toBe(3);

    for (const testCase of fixture.cases) {
      const transcript = readFileSync(join(fixtureRoot, testCase.transcriptFile), "utf8");
      const evidenceSpanIds = new Set(testCase.evidenceSpans.map((span) => span.id));
      const questionIds = new Set(testCase.generatedQuestions.map((question) => question.id));

      for (const span of testCase.evidenceSpans) {
        expect(transcript, `${testCase.id}:${span.id}`).toContain(span.quote);
      }

      const coreQuestions = testCase.generatedQuestions.filter((question) => question.kind === "core");
      const adaptiveFollowUps = testCase.generatedQuestions.filter((question) => question.kind === "adaptive_follow_up");
      expect(coreQuestions, testCase.id).toHaveLength(fixture.dimensionBlueprint.coreQuestionCount);
      expect(adaptiveFollowUps.length, testCase.id).toBeLessThanOrEqual(fixture.dimensionBlueprint.maxAdaptiveFollowUps);
      expect(new Set(coreQuestions.map((question) => question.dimension))).toEqual(new Set(expectedQuestionDimensions));

      for (const question of testCase.generatedQuestions) {
        expect(question.contextEvidenceSpanIds.length, question.id).toBeGreaterThan(0);
        expect(question.contextEvidenceSpanIds.every((id) => evidenceSpanIds.has(id)), question.id).toBe(true);
      }

      expect(testCase.userAnswers.map((answer) => answer.questionId).every((id) => questionIds.has(id))).toBe(true);

      for (const signal of testCase.answerDerivedSignals) {
        expect(expectedQuestionDimensions).toContain(signal.dimension);
        expect(signal.confidence).toBeGreaterThanOrEqual(0);
        expect(signal.confidence).toBeLessThanOrEqual(1);
        expect(signal.sourceQuestionIds.every((id) => questionIds.has(id)), signal.dimension).toBe(true);
        expect(signal.evidenceSpanIds.every((id) => evidenceSpanIds.has(id)), signal.dimension).toBe(true);
      }

      expect(testCase.finalProfileResult.mbtiType).toMatch(/^[EI][SN][TF][JP]$/);
      expect(Object.keys(testCase.finalProfileResult.mbtiAxes).sort()).toEqual(["E/I", "J/P", "S/N", "T/F"]);
      expect(Object.keys(testCase.finalProfileResult.oceanScores).sort()).toEqual([
        "agreeableness",
        "conscientiousness",
        "extraversion",
        "neuroticism",
        "openness"
      ]);
      for (const result of Object.values(testCase.finalProfileResult.mbtiAxes)) {
        expectValidDimensionResult(result);
      }
      for (const result of Object.values(testCase.finalProfileResult.oceanScores)) {
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(100);
        expectValidDimensionResult(result);
      }
      expect(testCase.finalProfileResult.nonClinicalBoundary).toMatch(/not a clinical diagnosis/i);
      expect(testCase.negativeAssertions.some((assertion) => assertion.includes("fixed questions alone"))).toBe(true);
    }
  });
});

function expectValidDimensionResult(result: DimensionResult): void {
  expect(result.confidence).toBeGreaterThanOrEqual(0);
  expect(result.confidence).toBeLessThanOrEqual(1);
  expect(result.evidenceSummary.length).toBeGreaterThan(0);
  expect(result.counterEvidenceSummary.length).toBeGreaterThan(0);
}
