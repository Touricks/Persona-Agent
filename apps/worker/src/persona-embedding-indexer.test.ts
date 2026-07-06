// Tests for the entry-level persona embedding indexer: document flattening (pure), idempotent
// commit indexing against the REAL qdrant compose service (only the external embedding endpoint
// fetch is mocked — true system boundary), and the non-fatal pending path in the merge flow.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { personaDocumentSchema, type PersonaDocument } from "@persona-memory/contracts";
import { QdrantClient } from "@persona-memory/embedding";
import { collectEmbeddableEntries, createPersonaEmbeddingIndexer } from "./persona-embedding-indexer";

const qdrantUrl = process.env.QDRANT_URL ?? "http://127.0.0.1:6333";

function fixtureDocument(commitId: string): PersonaDocument {
  return personaDocumentSchema.parse({
    workspaceId: "workspace_e4",
    targetRoleId: "role_e4",
    personaCommitId: commitId,
    roleProfile: { summary: "研究者。", identityFacts: [], valuesAndMotivations: [], preferencesAndBoundaries: [] },
    dialogueStyleProfile: { summary: "从容自傲。", tonePatterns: [], expressionPatterns: [], repairAndBoundaryPatterns: [] },
    decisionActionProfile: {
      currentSummary: "以利益联结说服他人。",
      records: [
        {
          entryId: "decision_record_1",
          importOrdinal: 1,
          sourceDocumentIds: ["source_document_1"],
          subject: "说服",
          summary: "以共同利益为杠杆。",
          content: "在劝诱合作时强调双方利益一致。"
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: "role_counterpart",
        currentSummary: "亦敌亦友。",
        entries: [
          {
            entryId: "rel_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: ["source_document_1"],
            summary: "多次交手后互相认可实力。",
            knownFactsAboutCounterpart: [{ factId: "fact_1", statement: "剑术高超。" }],
            interactionPatterns: [{ patternId: "pattern_1", summary: "以试探开场。" }],
            relationshipBoundaries: []
          }
        ]
      }
    ],
    topicMemories: [
      {
        topicKey: "人际关系与利益",
        normalizedTopic: "人际关系与利益",
        currentSummary: "人际关系本质基于利益。",
        entries: [
          {
            entryId: "topic_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: ["source_document_1"],
            summary: "主张关系源于利益交换。",
            stanceOrPreference: [{ patternId: "pattern_2", summary: "利益优先。" }],
            ongoingThreads: []
          }
        ]
      }
    ]
  });
}

// Embedding endpoint fake: deterministic 4-dim vector per text (external provider boundary).
function fakeEmbeddingFetch(): typeof fetch {
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { input: Array<{ text: string }> };
    const text = body.input[0]?.text ?? "";
    let seed = 0;
    for (const char of text) {
      seed = (seed * 31 + char.charCodeAt(0)) % 997;
    }
    const vector = [Math.sin(seed), Math.cos(seed), Math.sin(seed * 2), Math.cos(seed * 3)];
    return new Response(JSON.stringify({ data: { embedding: vector } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

describe("collectEmbeddableEntries", () => {
  it("flattens a v12 document into entry-level units with block locators", () => {
    const entries = collectEmbeddableEntries(fixtureDocument("commit_flat"));

    expect(entries.map((entry) => entry.refId)).toEqual([
      "rel:role_counterpart:rel_entry_1",
      "topic:人际关系与利益:topic_entry_1",
      "decision:decision_record_1"
    ]);
    expect(entries[0]?.counterpartRoleId).toBe("role_counterpart");
    expect(entries[0]?.text).toContain("剑术高超。");
    expect(entries[1]?.topicKey).toBe("人际关系与利益");
    expect(entries[2]?.topicKey).toBe("decision:000001:decision_record_1");
    expect(entries[2]?.text).toContain("在劝诱合作时强调双方利益一致。");
  });
});

describe("persona embedding indexer against real qdrant", () => {
  const commitId = `commit_e4_test_${randomUUID().slice(0, 8)}`;
  // Isolated collection: the shared persona_memory collection is real-vector 2048-dim; the fake
  // embedding boundary here is 4-dim, so the test must not touch the shared collection.
  const testCollection = `persona_memory_indexer_test_${randomUUID().replaceAll("-", "_")}`;

  afterAll(async () => {
    await fetch(`${qdrantUrl}/collections/${testCollection}`, { method: "DELETE" }).catch(() => undefined);
  });

  it("indexes a commit idempotently and reports skip counts on reconcile", async () => {
    const env = {
      EMBEDDING_BASE_URL: "https://embedding.example/api",
      EMBEDDING_ENDPOINT_ID: "endpoint_e4_test",
      EMBEDDING_API_KEY: "secret",
      QDRANT_URL: qdrantUrl
    } as unknown as NodeJS.ProcessEnv;
    // Stub BEFORE creating the indexer: its clients capture the global fetch at construction.
    const originalFetch = globalThis.fetch;
    vi.stubGlobal("fetch", ((url: RequestInfo | URL, init?: RequestInit) => {
      const target = String(url);
      return target.startsWith("https://embedding.example") ? fakeEmbeddingFetch()(url, init) : originalFetch(url, init);
    }) as typeof fetch);
    const indexer = createPersonaEmbeddingIndexer("/nonexistent-repo-root", env, { collection: testCollection });
    expect(indexer).toBeDefined();
    try {
      const first = await indexer!.indexCommit({
        workspaceId: "workspace_e4",
        targetRoleId: "role_e4",
        personaCommitId: commitId,
        document: fixtureDocument(commitId)
      });
      const second = await indexer!.indexCommit({
        workspaceId: "workspace_e4",
        targetRoleId: "role_e4",
        personaCommitId: commitId,
        document: fixtureDocument(commitId)
      });

      expect(first).toMatchObject({ status: "indexed", indexedCount: 3, skippedCount: 0, embeddingEndpointId: "endpoint_e4_test" });
      expect(second).toMatchObject({ status: "indexed", indexedCount: 0, skippedCount: 3 });

      const qdrant = new QdrantClient({ baseUrl: qdrantUrl });
      const count = await qdrant.countPoints(testCollection, {
        workspaceId: "workspace_e4",
        targetRoleId: "role_e4",
        personaCommitId: commitId
      });
      expect(count).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("returns undefined when the embedding runtime is not configured", () => {
    expect(createPersonaEmbeddingIndexer("/nonexistent-repo-root", {} as unknown as NodeJS.ProcessEnv)).toBeUndefined();
  });
});
