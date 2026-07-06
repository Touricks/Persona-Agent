// Shared batch embedding client (extracted from eval-harness per ADR-018 Addendum) against the
// configured Ark multimodal embedding endpoint. The vector cache is an INJECTABLE strategy: the
// product runtime uses the default in-memory cache (never writes the eval/ directory); the
// eval-harness injects its existing content-addressed disk cache so reruns never re-bill.
// Cache keys stay sha256(endpointId + "\n" + text) — byte-compatible with pre-extraction entries.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EmbeddingEnvConfig } from "./env";

const embeddingRequestConcurrency = 4;

export interface EmbeddingCacheEntry {
  endpointId: string;
  vector: number[];
}

// Pluggable vector cache: load may return undefined (miss); store persists one entry.
export interface EmbeddingVectorCache {
  load(key: string): EmbeddingCacheEntry | undefined;
  store(key: string, entry: EmbeddingCacheEntry): void;
}

// Default product-runtime cache: process-lifetime memory only, zero filesystem writes.
export class InMemoryEmbeddingCache implements EmbeddingVectorCache {
  private readonly entries = new Map<string, EmbeddingCacheEntry>();

  load(key: string): EmbeddingCacheEntry | undefined {
    return this.entries.get(key);
  }

  store(key: string, entry: EmbeddingCacheEntry): void {
    this.entries.set(key, entry);
  }
}

// Disk cache for injection by the eval-harness (one JSON file per key under cacheDir).
export class DiskEmbeddingCache implements EmbeddingVectorCache {
  private readonly cacheDir: string;

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
  }

  load(key: string): EmbeddingCacheEntry | undefined {
    const path = join(this.cacheDir, `${key}.json`);
    if (!existsSync(path)) {
      return undefined;
    }
    const entry = JSON.parse(readFileSync(path, "utf8")) as EmbeddingCacheEntry;

    return Array.isArray(entry.vector) ? entry : undefined;
  }

  store(key: string, entry: EmbeddingCacheEntry): void {
    mkdirSync(this.cacheDir, { recursive: true });
    writeFileSync(join(this.cacheDir, `${key}.json`), `${JSON.stringify(entry)}\n`, "utf8");
  }
}

export interface EmbeddingClientOptions {
  config: EmbeddingEnvConfig;
  cache?: EmbeddingVectorCache;
  fetchImpl?: typeof fetch;
}

// Batch embedding client with memory-first lookups over the injected cache strategy.
export class EmbeddingClient {
  private readonly config: EmbeddingEnvConfig;
  private readonly cache: EmbeddingVectorCache;
  private readonly fetchImpl: typeof fetch;
  private readonly memoryCache = new Map<string, number[]>();

  constructor(options: EmbeddingClientOptions) {
    this.config = options.config;
    this.cache = options.cache ?? new InMemoryEmbeddingCache();
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  get endpointId(): string {
    return this.config.endpointId;
  }

  // Embeds every unique text, serving repeats from memory and the injected cache; only misses hit the endpoint.
  async embedBatch(texts: string[]): Promise<Map<string, number[]>> {
    const unique = [...new Set(texts.filter((text) => text.length > 0))];
    const result = new Map<string, number[]>();
    const misses: string[] = [];
    for (const text of unique) {
      const cached = this.loadCached(text);
      if (cached === undefined) {
        misses.push(text);
      } else {
        result.set(text, cached);
      }
    }

    for (let start = 0; start < misses.length; start += embeddingRequestConcurrency) {
      const chunk = misses.slice(start, start + embeddingRequestConcurrency);
      const vectors = await Promise.all(chunk.map(async (text) => this.embedRemote(text)));
      chunk.forEach((text, index) => {
        const vector = vectors[index];
        if (vector === undefined) {
          throw new Error("Embedding batch returned fewer vectors than requested texts.");
        }
        this.storeCached(text, vector);
        result.set(text, vector);
      });
    }

    return result;
  }

  // Embeds a single text (convenience for the chat RAG query path).
  async embedOne(text: string): Promise<number[]> {
    const batch = await this.embedBatch([text]);
    const vector = batch.get(text);
    if (vector === undefined) {
      throw new Error("Embedding endpoint returned no vector for the requested text.");
    }

    return vector;
  }

  // Returns the embedding for one text that must already be primed via embedBatch.
  vectorFor(text: string): number[] {
    const vector = this.memoryCache.get(this.cacheKey(text));
    if (vector === undefined) {
      throw new Error("Embedding vector requested before embedBatch primed this text.");
    }

    return vector;
  }

  // Builds the content-addressed cache key binding vector identity to the endpoint id.
  private cacheKey(text: string): string {
    return createHash("sha256").update(`${this.config.endpointId}\n${text}`, "utf8").digest("hex");
  }

  // Loads one cached vector from memory or the injected cache; rejects entries from another endpoint.
  private loadCached(text: string): number[] | undefined {
    const key = this.cacheKey(text);
    const inMemory = this.memoryCache.get(key);
    if (inMemory !== undefined) {
      return inMemory;
    }

    const entry = this.cache.load(key);
    if (entry === undefined || entry.endpointId !== this.config.endpointId) {
      return undefined;
    }

    this.memoryCache.set(key, entry.vector);
    return entry.vector;
  }

  // Persists one vector to memory and the injected cache.
  private storeCached(text: string, vector: number[]): void {
    const key = this.cacheKey(text);
    this.memoryCache.set(key, vector);
    this.cache.store(key, { endpointId: this.config.endpointId, vector });
  }

  // Calls the multimodal embedding endpoint for one text and returns its vector.
  private async embedRemote(text: string): Promise<number[]> {
    const response = await this.fetchImpl(this.config.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`
      },
      body: JSON.stringify({ model: this.config.endpointId, input: [{ type: "text", text }] })
    });
    if (!response.ok) {
      throw new Error(`Embedding endpoint returned ${response.status} (no silent fallback at the client layer).`);
    }

    const body = (await response.json()) as { data?: { embedding?: number[] } | Array<{ embedding?: number[] }> };
    const embedding = Array.isArray(body.data) ? body.data[0]?.embedding : body.data?.embedding;
    if (!Array.isArray(embedding) || embedding.length === 0) {
      throw new Error("Embedding endpoint response did not contain a vector.");
    }

    return embedding;
  }
}

// Computes cosine similarity for two equal-length embedding vectors.
export function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length === 0 || left.length !== right.length) {
    throw new Error("Cosine similarity requires two non-empty vectors of equal length.");
  }

  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const l = left[index] ?? 0;
    const r = right[index] ?? 0;
    dot += l * r;
    leftNorm += l * l;
    rightNorm += r * r;
  }
  if (leftNorm === 0 || rightNorm === 0) {
    return 0;
  }

  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}
