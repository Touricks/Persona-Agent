import { createHash } from "node:crypto";

import {
  coreProfileSchema,
  coreValuePatternSchema,
  type CoreProfile,
  type CoreValueKey,
  type CoreValuePattern,
  type EvidenceRef,
  type ObservationRecord
} from "@persona-agent/contracts";
import { calculateEvidenceSupportSummary } from "../evidence/support-summary.js";

export interface AggregateCoreProfileInput {
  workspaceId: string;
  personId: string;
  snapshotId: string;
  observationRecords: ObservationRecord[];
  evidenceRefsById: Map<string, EvidenceRef>;
  generatedAt: string;
}

export function aggregateCoreProfile(input: AggregateCoreProfileInput): CoreProfile {
  const valueSystem: Record<string, CoreValuePattern[]> = {};
  const coreRecords = input.observationRecords
    .filter((record) => record.validationStatus === "validated")
    .filter((record) => record.domain === "core" && record.patternKey.domain === "core")
    .sort((left, right) => left.id.localeCompare(right.id));

  for (const [valueKey, records] of groupByCoreValueKey(coreRecords)) {
    valueSystem[valueKey] = [createCoreValuePattern(input, valueKey, records)];
  }

  return coreProfileSchema.parse({
    id: `core_${stableHash(input.workspaceId, input.personId, input.snapshotId)}`,
    workspaceId: input.workspaceId,
    personId: input.personId,
    snapshotId: input.snapshotId,
    identityFacts: [],
    valueSystem,
    generatedAt: input.generatedAt
  });
}

function createCoreValuePattern(
  input: AggregateCoreProfileInput,
  valueKey: CoreValueKey,
  records: ObservationRecord[]
): CoreValuePattern {
  const evidenceSummary = calculateEvidenceSupportSummary({
    observationRecords: records,
    evidenceRefsById: input.evidenceRefsById
  });
  const lifecycle =
    evidenceSummary.counterEvidenceCount > 0
      ? "mixed"
      : evidenceSummary.distinctEvidenceCount >= 2
        ? "active"
        : "needs_more_evidence";

  return coreValuePatternSchema.parse({
    id: `core_pattern_${stableHash(input.workspaceId, input.personId, input.snapshotId, valueKey)}`,
    workspaceId: input.workspaceId,
    personId: input.personId,
    snapshotId: input.snapshotId,
    valueKey,
    statement: records[0]?.claim ?? "Validated evidence is required before summarization.",
    behavioralImplications: [],
    limits: limitsForLifecycle(lifecycle),
    supportingObservationIds: records.map((record) => record.id),
    counterObservationIds: records
      .filter((record) => record.counterEvidenceRefIds.length > 0)
      .map((record) => record.id),
    evidenceSummary,
    lifecycle,
    createdAt: input.generatedAt
  });
}

function groupByCoreValueKey(records: ObservationRecord[]): Map<CoreValueKey, ObservationRecord[]> {
  const groups = new Map<CoreValueKey, ObservationRecord[]>();
  for (const record of records) {
    if (record.patternKey.domain !== "core") {
      continue;
    }
    const recordsForKey = groups.get(record.patternKey.key) ?? [];
    recordsForKey.push(record);
    groups.set(record.patternKey.key, recordsForKey);
  }
  return groups;
}

function limitsForLifecycle(lifecycle: CoreValuePattern["lifecycle"]): string[] {
  if (lifecycle === "mixed") {
    return ["Counter evidence is present; keep this pattern bounded."];
  }
  if (lifecycle === "needs_more_evidence") {
    return ["At least two independent evidence groups are required before activation."];
  }
  return ["Pattern is bounded to validated observations and may change with new counter evidence."];
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
