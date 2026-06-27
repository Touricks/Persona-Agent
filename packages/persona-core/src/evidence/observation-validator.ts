import { createHash } from "node:crypto";

import {
  observationRecordSchema,
  type CandidateObservation,
  type CanonicalTimelineMessage,
  type EvidenceRef,
  type EvidenceWindow,
  type ObservationRecord,
  type ObservationScope,
  type PersonaDomain,
  type PersonaPatternKey
} from "@persona-agent/contracts";
import { evaluateNumericContent, type NumericContentViolation } from "../policies/numeric-content-guard.js";
import { validateQuoteEvidence, type QuoteValidationRejectionReason } from "./quote-validator.js";

export type ObservationValidationRejectionReason =
  | QuoteValidationRejectionReason
  | "numeric_content"
  | "pattern_domain_mismatch";

export type ObservationValidationResult =
  | {
      ok: true;
      observationRecord: ObservationRecord;
      evidenceRefs: EvidenceRef[];
      counterEvidenceRefs: EvidenceRef[];
    }
  | {
      ok: false;
      reason: ObservationValidationRejectionReason;
      numericViolations?: NumericContentViolation[];
    };

export interface ValidateCandidateObservationEvidenceInput {
  workspaceId: string;
  sourceDocumentId: string;
  personId: string;
  evidenceWindow: EvidenceWindow;
  timeline: CanonicalTimelineMessage[];
  candidate: CandidateObservation;
  domain: PersonaDomain;
  patternKey: PersonaPatternKey;
  createdAt: string;
}

export function validateCandidateObservationEvidence(
  input: ValidateCandidateObservationEvidenceInput
): ObservationValidationResult {
  if (input.patternKey.domain !== input.domain) {
    return { ok: false, reason: "pattern_domain_mismatch" };
  }

  const numericResult = evaluateNumericContent({
    text: input.candidate.claim,
    quotedSegments: [
      ...input.candidate.evidence.map((pointer) => pointer.quote),
      ...(input.candidate.counterEvidence ?? []).map((pointer) => pointer.quote)
    ]
  });
  if (!numericResult.ok) {
    return { ok: false, reason: "numeric_content", numericViolations: numericResult.violations };
  }

  const evidenceRefs: EvidenceRef[] = [];
  for (const pointer of input.candidate.evidence) {
    const result = validateQuoteEvidence({ ...input, pointer });
    if (!result.ok) {
      return { ok: false, reason: result.reason };
    }
    evidenceRefs.push(result.evidenceRef);
  }

  const counterEvidenceRefs: EvidenceRef[] = [];
  for (const pointer of input.candidate.counterEvidence ?? []) {
    const result = validateQuoteEvidence({ ...input, pointer });
    if (!result.ok) {
      return { ok: false, reason: result.reason };
    }
    counterEvidenceRefs.push(result.evidenceRef);
  }

  const observedTimestamps = [...evidenceRefs, ...counterEvidenceRefs].map((ref) => ref.timestamp).sort();

  return {
    ok: true,
    observationRecord: observationRecordSchema.parse({
      id: `obs_${stableHash(
        input.workspaceId,
        input.personId,
        input.evidenceWindow.id,
        JSON.stringify(input.patternKey),
        evidenceRefs.map((ref) => ref.dedupeKey).join("|"),
        counterEvidenceRefs.map((ref) => ref.dedupeKey).join("|")
      )}`,
      workspaceId: input.workspaceId,
      personId: input.personId,
      sourceDocumentId: input.sourceDocumentId,
      evidenceWindowId: input.evidenceWindow.id,
      domain: input.domain,
      patternKey: input.patternKey,
      claim: input.candidate.claim,
      evidenceRefIds: evidenceRefs.map((ref) => ref.id),
      counterEvidenceRefIds: counterEvidenceRefs.map((ref) => ref.id),
      scope: createObservationScope(input.candidate),
      firstObservedAt: observedTimestamps[0],
      lastObservedAt: observedTimestamps[observedTimestamps.length - 1],
      validationStatus: "validated",
      createdAt: input.createdAt
    }),
    evidenceRefs,
    counterEvidenceRefs
  };
}

function createObservationScope(candidate: CandidateObservation): ObservationScope | undefined {
  if (!candidate.scopeHints) {
    return undefined;
  }

  const scope: ObservationScope = {};
  if (candidate.scopeHints.topicLabel) {
    scope.topicId = candidate.scopeHints.topicLabel;
  }
  if (candidate.scopeHints.situationLabel) {
    scope.situationLabel = candidate.scopeHints.situationLabel;
  }

  return Object.keys(scope).length > 0 ? scope : undefined;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
