// Embedding client for the E2 drift evaluator: batch text embedding against the configured
// external embedding endpoint with a content-addressed disk cache (sha256(endpointId + text) →
// vector under eval/cache/embeddings/), so reruns are deterministic and never re-bill.
// Request/response shape follows docs/reference/embedding/example.md (one fused embedding per call).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const embeddingRequestConcurrency = 4;

export interface EmbeddingEnvConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
}

export interface EmbeddingClientOptions {
  config: EmbeddingEnvConfig;
  cacheDir: string;
  fetchImpl?: typeof fetch;
}

interface EmbeddingCacheEntry {
  endpointId: string;
  vector: number[];
}

// Reads EMBEDDING_* config from the process environment, falling back to repo-root .env.local;
// returns undefined when any of the three variables is missing.
export function resolveEmbeddingEnv(repoRoot: string): EmbeddingEnvConfig | undefined {
  const fileEnv = parseEnvLocal(join(repoRoot, ".env.local"));
  const read = (key: string): string | undefined => {
    const value = process.env[key] ?? fileEnv[key];
    return value !== undefined && value.length > 0 ? value : undefined;
  };
  const baseUrl = read("EMBEDDING_BASE_URL");
  const endpointId = read("EMBEDDING_ENDPOINT_ID");
  const apiKey = read("EMBEDDING_API_KEY");
  if (baseUrl === undefined || endpointId === undefined || apiKey === undefined) {
    return undefined;
  }

  return { baseUrl, endpointId, apiKey };
}

// Throws the explicit no-silent-fallback error required by the drift-analyze embedding gate.
export function requireEmbeddingEnv(repoRoot: string): EmbeddingEnvConfig {
  const config = resolveEmbeddingEnv(repoRoot);
  if (config === undefined) {
    throw new Error(
      "Embedding mode is on but EMBEDDING_BASE_URL / EMBEDDING_ENDPOINT_ID / EMBEDDING_API_KEY are not configured (.env.local or environment). Refusing to fall back silently: configure the embedding provider or pass --embedding off (fallback drift numbers must not be quoted externally)."
    );
  }

  return config;
}

// Parses a dotenv-style file into key/value pairs without shell expansion; missing file yields {}.
function parseEnvLocal(path: string): Record<string, string> {
  if (!existsSync(path)) {
    return {};
  }

  const parsed: Record<string, string> = {};
  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }
    const equalsIndex = line.indexOf("=");
    if (equalsIndex <= 0) {
      continue;
    }
    const key = line.slice(0, equalsIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) {
      continue;
    }
    parsed[key] = line
      .slice(equalsIndex + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/u, "$2");
  }

  return parsed;
}

// Batch embedding client with a per-text disk cache; safe to reuse across analyze/pack commands.
export class EmbeddingClient {
  private readonly config: EmbeddingEnvConfig;
  private readonly cacheDir: string;
  private readonly fetchImpl: typeof fetch;
  private readonly memoryCache = new Map<string, number[]>();

  constructor(options: EmbeddingClientOptions) {
    this.config = options.config;
    this.cacheDir = options.cacheDir;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  get endpointId(): string {
    return this.config.endpointId;
  }

  // Embeds every unique text, serving repeats from memory and disk cache; only cache misses hit the endpoint.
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

  // Loads one cached vector from memory or disk; rejects disk entries recorded for another endpoint.
  private loadCached(text: string): number[] | undefined {
    const key = this.cacheKey(text);
    const inMemory = this.memoryCache.get(key);
    if (inMemory !== undefined) {
      return inMemory;
    }

    const path = join(this.cacheDir, `${key}.json`);
    if (!existsSync(path)) {
      return undefined;
    }

    const entry = JSON.parse(readFileSync(path, "utf8")) as EmbeddingCacheEntry;
    if (entry.endpointId !== this.config.endpointId || !Array.isArray(entry.vector)) {
      return undefined;
    }

    this.memoryCache.set(key, entry.vector);
    return entry.vector;
  }

  // Persists one vector to memory and the disk cache.
  private storeCached(text: string, vector: number[]): void {
    const key = this.cacheKey(text);
    this.memoryCache.set(key, vector);
    mkdirSync(this.cacheDir, { recursive: true });
    const entry: EmbeddingCacheEntry = { endpointId: this.config.endpointId, vector };
    writeFileSync(join(this.cacheDir, `${key}.json`), `${JSON.stringify(entry)}\n`, "utf8");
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
      throw new Error(`Embedding endpoint returned ${response.status} for a drift text (no fallback; aborting analysis).`);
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
