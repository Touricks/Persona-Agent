import {
  relationshipMemorySchema,
  type EvidenceRef,
  type ObservationRecord,
  type RelationshipMemory
} from "@persona-agent/contracts";
import { aggregateNonCorePatterns } from "./non-core-patterns.js";

export interface AggregateRelationshipMemoriesInput {
  workspaceId: string;
  snapshotId: string;
  observationRecords: ObservationRecord[];
  evidenceRefsById: Map<string, EvidenceRef>;
  generatedAt: string;
}

export function aggregateRelationshipMemories(
  input: AggregateRelationshipMemoriesInput
): RelationshipMemory[] {
  return [...groupRelationshipRecords(input.observationRecords).entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, records]) => {
      const firstRecord = records[0];
      if (!firstRecord?.scope?.relationshipPersonId) {
        throw new Error("Relationship aggregation requires owner and counterpart person ids.");
      }

      return relationshipMemorySchema.parse({
        ownerPersonId: firstRecord.personId,
        counterpartPersonId: firstRecord.scope.relationshipPersonId,
        snapshotId: input.snapshotId,
        patterns: aggregateNonCorePatterns({
          workspaceId: input.workspaceId,
          personId: firstRecord.personId,
          snapshotId: input.snapshotId,
          domain: "relationship",
          observationRecords: records,
          evidenceRefsById: input.evidenceRefsById,
          generatedAt: input.generatedAt
        }),
        generatedAt: input.generatedAt
      });
    });
}

function groupRelationshipRecords(records: ObservationRecord[]): Map<string, ObservationRecord[]> {
  const groups = new Map<string, ObservationRecord[]>();
  for (const record of records) {
    if (
      record.validationStatus !== "validated" ||
      record.domain !== "relationship" ||
      record.patternKey.domain !== "relationship" ||
      !record.scope?.relationshipPersonId
    ) {
      continue;
    }
    const key = `${record.personId}->${record.scope.relationshipPersonId}`;
    const recordsForKey = groups.get(key) ?? [];
    recordsForKey.push(record);
    groups.set(key, recordsForKey);
  }
  return groups;
}
