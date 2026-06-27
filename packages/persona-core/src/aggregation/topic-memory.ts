import { topicMemorySchema, type EvidenceRef, type ObservationRecord, type TopicMemory } from "@persona-agent/contracts";
import { aggregateNonCorePatterns } from "./non-core-patterns.js";

export interface AggregateTopicMemoriesInput {
  workspaceId: string;
  snapshotId: string;
  observationRecords: ObservationRecord[];
  evidenceRefsById: Map<string, EvidenceRef>;
  generatedAt: string;
}

export function aggregateTopicMemories(input: AggregateTopicMemoriesInput): TopicMemory[] {
  return [...groupTopicRecords(input.observationRecords).entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, records]) => {
      const firstRecord = records[0];
      if (!firstRecord?.scope?.topicId) {
        throw new Error("Topic aggregation requires person id and topic id.");
      }

      return topicMemorySchema.parse({
        personId: firstRecord.personId,
        snapshotId: input.snapshotId,
        topicId: firstRecord.scope.topicId,
        normalizedTopic: normalizeTopic(firstRecord.scope.topicId),
        originalTopicLabels: [...new Set(records.map((record) => record.scope?.topicId).filter(isString))],
        patterns: aggregateNonCorePatterns({
          workspaceId: input.workspaceId,
          personId: firstRecord.personId,
          snapshotId: input.snapshotId,
          domain: "topic",
          observationRecords: records,
          evidenceRefsById: input.evidenceRefsById,
          generatedAt: input.generatedAt
        }),
        generatedAt: input.generatedAt
      });
    });
}

function groupTopicRecords(records: ObservationRecord[]): Map<string, ObservationRecord[]> {
  const groups = new Map<string, ObservationRecord[]>();
  for (const record of records) {
    if (
      record.validationStatus !== "validated" ||
      record.domain !== "topic" ||
      record.patternKey.domain !== "topic" ||
      !record.scope?.topicId
    ) {
      continue;
    }
    const key = `${record.personId}:${record.scope.topicId}`;
    const recordsForKey = groups.get(key) ?? [];
    recordsForKey.push(record);
    groups.set(key, recordsForKey);
  }
  return groups;
}

function normalizeTopic(topicId: string): string {
  return topicId.trim().toLowerCase();
}

function isString(value: string | undefined): value is string {
  return typeof value === "string";
}
