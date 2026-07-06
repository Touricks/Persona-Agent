// Persona memory embedding indexer (ADR-018/E4): after savePersonaVersion creates a commit, index
// that commit's memory entries into qdrant at ENTRY-LEVEL granularity (relationship entry / topic
// entry / decision record). Runs synchronously in the merge flow, failure is NON-FATAL (the caller
// records a pending summary instead of failing the build; the backfill CLI doubles as reconcile).
// Vectors are a rebuildable cache: never part of the document hash; point ids are deterministic
// per (personaCommitId, refId) so re-runs upsert idempotently and a reconcile pass adds zero new
// points for an already-indexed commit. completed_no_delta builds are skipped by the caller.
import { createHash } from "node:crypto";
import type { PersonaDocument } from "@persona-memory/contracts";
import {
  EmbeddingClient,
  QdrantClient,
  personaMemoryCollection,
  pointIdForRef,
  resolvePersonaRagEnv,
  type PersonaMemoryBlockKind,
  type PersonaMemoryPoint
} from "@persona-memory/embedding";

export interface PersonaEmbeddingIndexSummary {
  targetRoleId: string;
  personaCommitId: string;
  status: "indexed" | "pending";
  indexedCount?: number;
  skippedCount?: number;
  embeddingEndpointId?: string;
  reason?: string;
}

export interface PersonaEmbeddingIndexer {
  indexCommit(input: { workspaceId: string; targetRoleId: string; personaCommitId: string; document: PersonaDocument }): Promise<PersonaEmbeddingIndexSummary>;
}

interface EmbeddableEntry {
  refId: string;
  blockKind: PersonaMemoryBlockKind;
  text: string;
  counterpartRoleId?: string;
  topicKey?: string;
}

// Creates the indexer from EMBEDDING_* / QDRANT_URL env; undefined when the RAG runtime is not
// configured (callers then record a pending summary — configuration absence degrades, never mocks).
export function createPersonaEmbeddingIndexer(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  options: { collection?: string } = {}
): PersonaEmbeddingIndexer | undefined {
  const config = resolvePersonaRagEnv(repoRoot, env);
  if (config === undefined) {
    return undefined;
  }
  const collection = options.collection ?? personaMemoryCollection;
  const embeddingClient = new EmbeddingClient({ config: config.embedding });
  const qdrantClient = new QdrantClient({ baseUrl: config.qdrantUrl });

  return {
    async indexCommit(input) {
      const entries = collectEmbeddableEntries(input.document);
      if (entries.length === 0) {
        return {
          targetRoleId: input.targetRoleId,
          personaCommitId: input.personaCommitId,
          status: "indexed",
          indexedCount: 0,
          skippedCount: 0,
          embeddingEndpointId: embeddingClient.endpointId
        };
      }

      const idByRef = new Map(entries.map((entry) => [entry.refId, pointIdForRef(input.personaCommitId, entry.refId)]));
      const existingIds = await qdrantClient.retrieveExistingIds(
        collection,
        [...idByRef.values()]
      ).catch((error: unknown) => {
        // A missing collection is expected on first index; other failures surface to the caller.
        if (isMissingCollection(error)) {
          return new Set<string>();
        }
        throw error;
      });
      const fresh = entries.filter((entry) => !existingIds.has(idByRef.get(entry.refId) ?? ""));
      if (fresh.length === 0) {
        return {
          targetRoleId: input.targetRoleId,
          personaCommitId: input.personaCommitId,
          status: "indexed",
          indexedCount: 0,
          skippedCount: entries.length,
          embeddingEndpointId: embeddingClient.endpointId
        };
      }

      const vectors = await embeddingClient.embedBatch(fresh.map((entry) => entry.text));
      const firstVector = vectors.get(fresh[0]?.text ?? "");
      if (firstVector === undefined) {
        throw new Error("Embedding batch returned no vector for the first entry text.");
      }
      await qdrantClient.ensureCollection(collection, firstVector.length);
      const points: PersonaMemoryPoint[] = fresh.map((entry) => {
        const vector = vectors.get(entry.text);
        if (vector === undefined) {
          throw new Error(`Embedding batch missed entry text for ref '${entry.refId}'.`);
        }
        return {
          id: idByRef.get(entry.refId) ?? pointIdForRef(input.personaCommitId, entry.refId),
          vector,
          payload: {
            workspaceId: input.workspaceId,
            targetRoleId: input.targetRoleId,
            personaCommitId: input.personaCommitId,
            blockKind: entry.blockKind,
            refId: entry.refId,
            contentHash: createHash("sha256").update(entry.text, "utf8").digest("hex"),
            modelId: embeddingClient.endpointId,
            ...(entry.counterpartRoleId === undefined ? {} : { counterpartRoleId: entry.counterpartRoleId }),
            ...(entry.topicKey === undefined ? {} : { topicKey: entry.topicKey })
          }
        };
      });
      await qdrantClient.upsertPoints(collection, points);

      return {
        targetRoleId: input.targetRoleId,
        personaCommitId: input.personaCommitId,
        status: "indexed",
        indexedCount: points.length,
        skippedCount: entries.length - fresh.length,
        embeddingEndpointId: embeddingClient.endpointId
      };
    }
  };
}

// Flattens a v12 PersonaDocument into entry-level embeddable units. The embedded text is the
// entry's retrieval-bearing content (summary plus fact/pattern statements), composed
// deterministically so contentHash is stable for identical entries across commits.
export function collectEmbeddableEntries(document: PersonaDocument): EmbeddableEntry[] {
  const entries: EmbeddableEntry[] = [];
  for (const relationship of document.relationshipMemories) {
    for (const entry of relationship.entries) {
      const lines = [
        entry.summary,
        ...entry.knownFactsAboutCounterpart.map((fact) => fact.statement),
        ...entry.interactionPatterns.map((pattern) => pattern.summary),
        ...entry.relationshipBoundaries.map((pattern) => pattern.summary),
        ...(entry.perceivedCounterpartView ?? []).map((view) => view.statement)
      ];
      entries.push({
        refId: `rel:${relationship.counterpartRoleId}:${entry.entryId}`,
        blockKind: "relationship_entry",
        text: lines.join("\n"),
        counterpartRoleId: relationship.counterpartRoleId
      });
    }
  }
  for (const topic of document.topicMemories) {
    for (const entry of topic.entries) {
      const lines = [
        `${topic.topicKey}：${entry.summary}`,
        ...entry.stanceOrPreference.map((pattern) => pattern.summary),
        ...entry.ongoingThreads.map((pattern) => pattern.summary)
      ];
      entries.push({
        refId: `topic:${topic.normalizedTopic}:${entry.entryId}`,
        blockKind: "topic_entry",
        text: lines.join("\n"),
        topicKey: topic.topicKey
      });
    }
  }
  const decisionRecords = [...document.decisionActionProfile.records];
  for (const record of decisionRecords) {
    entries.push({
      refId: `decision:${record.entryId}`,
      blockKind: "decision_record",
      text: `${record.subject}：${record.summary}\n${record.content}`,
      // The decision block row key in persona_profile_blocks (sortable per-record topic_key).
      topicKey: `decision:${String(record.importOrdinal).padStart(6, "0")}:${record.entryId}`
    });
  }

  return entries;
}

// Detects qdrant's missing-collection error without string-matching internals too tightly.
function isMissingCollection(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === 404
  );
}
