# Fixture Contracts

## Demo Fixture Set

```ts
interface DemoFixtureSet {
  fixtureId: string;
  description: string;
  transcriptText: string;
  cards: AttitudeCard[];
  evidenceSpans: EvidenceSpan[];
  transferAnswers: TransferAnswer[];
  corrections: CorrectionGuidance[];
  memory: MemoryDocumentResponse;
  evidenceGaps: EvidenceGap[];
}
```

Rules:

- `transcriptText` must preserve source speaker labels and cannot pre-bind
  product roles.
- Cards and evidence spans must reference each other consistently.
- Memory entries must include source references.
- Evidence gaps must not include card claims or persona facts.

## Eval Question Set

```ts
interface EvalQuestionSet {
  setId: string;
  questions: Array<{
    id: string;
    questionText: string;
    expectedMode: "direct" | "applied" | "bounded" | "no_answer";
  }>;
}
```

Rules:

- Must include at least one unsupported question.
- Must be importable from tests and eval scripts.
- Expected answer mode is an eval assertion, not provider prompt text.

## Test-only Mock Fixture

Mock provider fixtures must be named with `test` or `mock` and must not be
imported by `apps/web`, `apps/api`, or `apps/worker` runtime entrypoints.
