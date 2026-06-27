import { createHash } from "node:crypto";

import {
  aggregatedPersonaPatternSchema,
  type AggregatedPersonaPattern,
  type EvidenceRef,
  type ObservationRecord,
  type PersonaDomain
} from "@persona-agent/contracts";
import { calculateEvidenceSupportSummary } from "../evidence/support-summary.js";

export interface AggregateNonCorePatternsInput {
  workspaceId: string;
  personId: string;
  snapshotId: string;
  domain: Exclude<PersonaDomain, "core">;
  observationRecords: ObservationRecord[];
  evidenceRefsById: Map<string, EvidenceRef>;
  generatedAt: string;
}

export function aggregateNonCorePatterns(
  input: AggregateNonCorePatternsInput
): Record<string, AggregatedPersonaPattern[]> {
  const patterns: Record<string, AggregatedPersonaPattern[]> = {};
  const records = input.observationRecords
    .filter((record) => record.validationStatus === "validated")
    .filter((record) => record.domain === input.domain && record.patternKey.domain === input.domain)
    .sort((left, right) => left.id.localeCompare(right.id));

  for (const [key, recordsForKey] of groupRecordsByKey(records)) {
    const evidenceSummary = calculateEvidenceSupportSummary({
      observationRecords: recordsForKey,
      evidenceRefsById: input.evidenceRefsById
    });
    patterns[key] = [
      aggregatedPersonaPatternSchema.parse({
        id: `agg_${stableHash(input.workspaceId, input.personId, input.snapshotId, input.domain, key)}`,
        workspaceId: input.workspaceId,
        personId: input.personId,
        snapshotId: input.snapshotId,
        patternKey: { domain: input.domain, key } as AggregatedPersonaPattern["patternKey"],
        summary: recordsForKey[0]?.claim ?? "Validated observations are required before aggregation.",
        observationIds: recordsForKey.map((record) => record.id),
        scope: recordsForKey.find((record) => record.scope)?.scope,
        evidenceSummary,
        lifecycle: evidenceSummary.counterEvidenceCount > 0 ? "mixed" : "active",
        createdAt: input.generatedAt
      })
    ];
  }

  return patterns;
}

function groupRecordsByKey(records: ObservationRecord[]): Map<string, ObservationRecord[]> {
  const groups = new Map<string, ObservationRecord[]>();
  for (const record of records) {
    const key = record.patternKey.key;
    const recordsForKey = groups.get(key) ?? [];
    recordsForKey.push(record);
    groups.set(key, recordsForKey);
  }
  return groups;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
