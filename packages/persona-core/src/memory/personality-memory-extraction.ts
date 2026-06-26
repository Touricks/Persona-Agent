import type {
  AttitudeCard,
  BrandedId,
  CanonicalTimelineMessage,
  CorrectionGuidance,
  EvidenceGap,
  EvidenceSpan,
  MemoryPatch,
  OrientationAssumptions,
  PersonalityDimensionSet,
  PersonalitySignalInput,
  SpeakerBindingInput
} from "@persona-agent/contracts";

export interface PersonalityMemoryExtractionInput {
  workspaceId: BrandedId<"ws">;
  dimensionSet: PersonalityDimensionSet;
  orientationSnapshot: OrientationAssumptions;
  timelineMessages: CanonicalTimelineMessage[];
  speakerBindings: SpeakerBindingInput[];
  evidenceSpans: EvidenceSpan[];
  attitudeCards: AttitudeCard[];
  corrections: CorrectionGuidance[];
  evidenceGaps: EvidenceGap[];
}

export interface BuildPersonalityMemoryExtractionInputArgs {
  workspaceId: BrandedId<"ws">;
  dimensionSet?: PersonalityDimensionSet;
  orientationSnapshot: OrientationAssumptions;
  timelineMessages: CanonicalTimelineMessage[];
  speakerBindings: SpeakerBindingInput[];
  evidenceSpans: EvidenceSpan[];
  attitudeCards: AttitudeCard[];
  corrections?: CorrectionGuidance[];
  evidenceGaps?: EvidenceGap[];
}

export class PersonalityMemoryValidationError extends Error {
  constructor(readonly reasons: string[]) {
    super(`Invalid personality memory extraction: ${reasons.join("; ")}`);
    this.name = "PersonalityMemoryValidationError";
  }
}

export function buildPersonalityMemoryExtractionInput(
  input: BuildPersonalityMemoryExtractionInputArgs
): PersonalityMemoryExtractionInput {
  return {
    workspaceId: input.workspaceId,
    dimensionSet: input.dimensionSet ?? "combined_mbti_ocean",
    orientationSnapshot: input.orientationSnapshot,
    timelineMessages: input.timelineMessages,
    speakerBindings: input.speakerBindings,
    evidenceSpans: input.evidenceSpans,
    attitudeCards: input.attitudeCards,
    corrections: input.corrections ?? [],
    evidenceGaps: input.evidenceGaps ?? []
  };
}

export function validatePersonalityMemoryExtraction(input: {
  dimensionSet: PersonalityDimensionSet;
  memoryPatch: MemoryPatch;
  signals: PersonalitySignalInput[];
  evidenceSpans: EvidenceSpan[];
  attitudeCards: AttitudeCard[];
}): void {
  const reasons: string[] = [];
  const evidenceSpanIds = new Set(input.evidenceSpans.map((span) => span.id));
  const cardById = new Map(input.attitudeCards.map((card) => [card.id, card]));

  for (const [index, signal] of input.signals.entries()) {
    if (!dimensionAllowed(input.dimensionSet, signal.dimension)) {
      reasons.push(`signal ${index} dimension ${signal.dimension} is not allowed by ${input.dimensionSet}`);
    }
    for (const evidenceSpanId of signal.evidenceSpanIds) {
      if (!evidenceSpanIds.has(evidenceSpanId)) {
        reasons.push(`signal ${index} references unknown evidence span ${evidenceSpanId}`);
      }
    }
    for (const evidenceSpanId of signal.counterEvidenceSpanIds) {
      if (!evidenceSpanIds.has(evidenceSpanId)) {
        reasons.push(`signal ${index} references unknown counter evidence span ${evidenceSpanId}`);
      }
    }
  }

  for (const [index, entry] of input.memoryPatch.entries.entries()) {
    const graphHints = entry.graphHints ?? [];
    if (!graphHints.some((hint) => hint.startsWith("dimension:"))) {
      reasons.push(`memory entry ${index} is missing dimension graphHints`);
    }
    if (!graphHints.some((hint) => hint.startsWith("behavior:") || hint.startsWith("retrieval:"))) {
      reasons.push(`memory entry ${index} looks orientation-only because no behavior or retrieval hint is present`);
    }

    const attitudeCardRefs = entry.sourceRefs.filter((sourceRef) => sourceRef.type === "attitude_card");
    if (attitudeCardRefs.length === 0) {
      reasons.push(`memory entry ${index} must cite at least one attitude_card source`);
    }
    for (const sourceRef of attitudeCardRefs) {
      const card = cardById.get(sourceRef.id as BrandedId<"card">);
      if (!card) {
        reasons.push(`memory entry ${index} references unknown attitude card ${sourceRef.id}`);
        continue;
      }
      if (card.evidenceSpanIds.length === 0 || card.evidenceSpanIds.some((evidenceSpanId) => !evidenceSpanIds.has(evidenceSpanId))) {
        reasons.push(`memory entry ${index} attitude card ${sourceRef.id} does not resolve to known evidence`);
      }
    }
  }

  if (reasons.length > 0) {
    throw new PersonalityMemoryValidationError(reasons);
  }
}

export function renderPersonalitySignals(signals: PersonalitySignalInput[]): string {
  if (signals.length === 0) {
    return "## Personality Signals\n\nNo personality dimension signals were extracted.";
  }

  return [
    "## Personality Signals",
    "",
    ...signals.map(
      (signal) =>
        `- (${signal.dimension}, ${signal.subjectRole}, ${(signal.confidence * 100).toFixed(0)}%) ${signal.observedDirection}`
    )
  ].join("\n");
}

function dimensionAllowed(dimensionSet: PersonalityDimensionSet, dimension: PersonalitySignalInput["dimension"]): boolean {
  if (dimensionSet === "mbti_only") {
    return dimension.startsWith("MBTI_");
  }
  if (dimensionSet === "ocean_only") {
    return dimension.startsWith("OCEAN_");
  }
  return true;
}
