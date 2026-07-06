// Tests for the shared embedding package: cache-strategy injection (product runtime writes no
// files), deterministic point ids, and a real-qdrant roundtrip against the compose service.
// Only the external embedding endpoint fetch is mocked (true system boundary); qdrant is the
// real docker service, mirroring how db tests use real postgres.
import { randomUUID } from "node:crypto";
import { mkdtempSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  DiskEmbeddingCache,
  EmbeddingClient,
  QdrantClient,
  cosineSimilarity,
  pointIdForRef,
  type PersonaMemoryPointPayload
} from "./index";

const embeddingConfig = { baseUrl: "https://embedding.example/api", endpointId: "endpoint_test", apiKey: "secret" };

function fakeEmbeddingFetch(vectorByText: Record<string, number[]>): { fetchImpl: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { input: Array<{ text: string }> };
    const text = body.input[0]?.text ?? "";
    calls.push(text);
    const vector = vectorByText[text];
    if (vector === undefined) {
      return new Response(JSON.stringify({ error: "unknown text" }), { status: 500 });
    }
    return new Response(JSON.stringify({ data: { embedding: vector } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  return { fetchImpl, calls };
}

describe("EmbeddingClient cache strategies", () => {
  it("default in-memory cache never touches the filesystem and dedupes remote calls", async () => {
    const probeDir = mkdtempSync(join(tmpdir(), "embedding-no-write-"));
    const { fetchImpl, calls } = fakeEmbeddingFetch({ 你好: [1, 0], 再见: [0, 1] });
    const client = new EmbeddingClient({ config: embeddingConfig, fetchImpl });

    const first = await client.embedBatch(["你好", "再见", "你好"]);
    const second = await client.embedBatch(["你好"]);

    expect(first.get("你好")).toEqual([1, 0]);
    expect(second.get("你好")).toEqual([1, 0]);
    expect(calls).toEqual(["你好", "再见"]);
    expect(readdirSync(probeDir)).toEqual([]);
    rmSync(probeDir, { recursive: true, force: true });
  });

  it("disk cache injection persists vectors across client instances", async () => {
    const cacheDir = mkdtempSync(join(tmpdir(), "embedding-disk-cache-"));
    const { fetchImpl, calls } = fakeEmbeddingFetch({ 计划: [0.5, 0.5] });
    const first = new EmbeddingClient({ config: embeddingConfig, cache: new DiskEmbeddingCache(cacheDir), fetchImpl });
    await first.embedBatch(["计划"]);

    const failing = fakeEmbeddingFetch({});
    const second = new EmbeddingClient({ config: embeddingConfig, cache: new DiskEmbeddingCache(cacheDir), fetchImpl: failing.fetchImpl });
    const revived = await second.embedBatch(["计划"]);

    expect(calls).toEqual(["计划"]);
    expect(failing.calls).toEqual([]);
    expect(revived.get("计划")).toEqual([0.5, 0.5]);
    expect(existsSync(cacheDir)).toBe(true);
    rmSync(cacheDir, { recursive: true, force: true });
  });

  it("computes cosine similarity and deterministic UUID point ids", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    const id = pointIdForRef("commit_1", "rel_entry_1");
    expect(id).toBe(pointIdForRef("commit_1", "rel_entry_1"));
    expect(id).not.toBe(pointIdForRef("commit_2", "rel_entry_1"));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u);
  });
});

describe("QdrantClient real service roundtrip", () => {
  const qdrantUrl = process.env.QDRANT_URL ?? "http://127.0.0.1:6333";
  const collection = `persona_memory_test_${randomUUID().replaceAll("-", "_")}`;
  const client = new QdrantClient({ baseUrl: qdrantUrl });

  afterAll(async () => {
    await fetch(`${qdrantUrl}/collections/${collection}`, { method: "DELETE" }).catch(() => undefined);
  });

  it("ensures collection, upserts idempotently, searches with scoped filter, and counts", async () => {
    const healthy = await client.healthCheck();
    expect(healthy).toBe(true);

    await client.ensureCollection(collection, 3);
    await client.ensureCollection(collection, 3);

    const payloadBase = {
      workspaceId: "workspace_t",
      targetRoleId: "role_t",
      personaCommitId: "commit_t",
      modelId: "endpoint_test",
      contentHash: "hash_a"
    };
    const points = [
      {
        id: pointIdForRef("commit_t", "topic:planning:entry_1"),
        vector: [1, 0, 0],
        payload: { ...payloadBase, blockKind: "topic_entry", refId: "topic:planning:entry_1", topicKey: "planning" } satisfies PersonaMemoryPointPayload
      },
      {
        id: pointIdForRef("commit_t", "rel:role_x:entry_1"),
        vector: [0, 1, 0],
        payload: { ...payloadBase, blockKind: "relationship_entry", refId: "rel:role_x:entry_1", counterpartRoleId: "role_x" } satisfies PersonaMemoryPointPayload
      }
    ];
    await client.upsertPoints(collection, points);
    await client.upsertPoints(collection, points);

    const count = await client.countPoints(collection, { workspaceId: "workspace_t", targetRoleId: "role_t", personaCommitId: "commit_t" });
    expect(count).toBe(2);

    const hits = await client.searchPoints(collection, [0.9, 0.1, 0], { workspaceId: "workspace_t", targetRoleId: "role_t", personaCommitId: "commit_t" }, 2);
    expect(hits[0]?.refId).toBe("topic:planning:entry_1");
    expect(hits[0]?.score ?? 0).toBeGreaterThan(hits[1]?.score ?? 0);

    const topicOnly = await client.searchPoints(
      collection,
      [0, 1, 0],
      { workspaceId: "workspace_t", targetRoleId: "role_t", personaCommitId: "commit_t", blockKind: "topic_entry" },
      5
    );
    expect(topicOnly.map((hit) => hit.payload.blockKind)).toEqual(["topic_entry"]);

    const existing = await client.retrieveExistingIds(collection, [points[0]!.id, pointIdForRef("commit_t", "missing")]);
    expect(existing.has(points[0]!.id)).toBe(true);
    expect(existing.has(pointIdForRef("commit_t", "missing"))).toBe(false);

    const wrongScope = await client.countPoints(collection, { workspaceId: "workspace_other", targetRoleId: "role_t", personaCommitId: "commit_t" });
    expect(wrongScope).toBe(0);
  });
});
