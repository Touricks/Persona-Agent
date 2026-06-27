export const numericContentGuardPolicy = {
  forbidModelGeneratedNumbersIn: [
    "candidate_claim",
    "pattern_statement",
    "pattern_summary",
    "behavioral_implications",
    "answer_text"
  ],
  allowedNumbers: [
    "numbers_verbatim_in_quote",
    "system_computed_evidence_counts",
    "system_computed_timestamps",
    "commit_number",
    "source_span",
    "token_cost_metrics"
  ]
} as const;

export type NumericContentViolationKind = "number_without_evidence" | "frequency_claim" | "stability_claim";

export interface NumericContentViolation {
  kind: NumericContentViolationKind;
  text: string;
}

export interface EvaluateNumericContentInput {
  text: string;
  quotedSegments?: string[];
  allowSystemComputedNumbers?: boolean;
}

export interface NumericContentGuardResult {
  ok: boolean;
  violations: NumericContentViolation[];
}

const numericExpressionPattern = /\d+(?:[.,]\d+)?%?/g;
const frequencyClaimPattern = /经常|总是|频繁|常常|往往|多次|三次|反复|always|frequently|often/iu;
const stabilityClaimPattern = /长期|近期|稳定|一贯|持续|long-term|recent|stable|consistently/iu;

export function evaluateNumericContent(input: EvaluateNumericContentInput): NumericContentGuardResult {
  const violations: NumericContentViolation[] = [];

  const frequencyMatch = input.text.match(frequencyClaimPattern);
  if (frequencyMatch?.[0]) {
    violations.push({ kind: "frequency_claim", text: frequencyMatch[0] });
  }

  const stabilityMatch = input.text.match(stabilityClaimPattern);
  if (stabilityMatch?.[0]) {
    violations.push({ kind: "stability_claim", text: stabilityMatch[0] });
  }

  if (!input.allowSystemComputedNumbers) {
    for (const match of input.text.matchAll(numericExpressionPattern)) {
      const numberText = match[0];
      if (!isNumberCoveredByQuote(numberText, input.quotedSegments ?? [])) {
        violations.push({ kind: "number_without_evidence", text: numberText });
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations
  };
}

function isNumberCoveredByQuote(numberText: string, quotedSegments: string[]): boolean {
  return quotedSegments.some((segment) => segment.includes(numberText));
}
