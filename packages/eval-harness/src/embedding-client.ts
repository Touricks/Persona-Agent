// Eval-harness embedding adapter over the shared @persona-memory/embedding package (ADR-018
// Addendum extraction). Keeps this module's historical surface (EmbeddingClient with a cacheDir
// option, resolveEmbeddingEnv/requireEmbeddingEnv, cosineSimilarity) so cli/drift call sites and
// external docs stay valid, while the client implementation and cache-key format live in the
// shared package. The disk cache path (eval/cache/embeddings/) is injected HERE — the shared
// package's default cache is memory-only so the product runtime never writes the eval/ directory.
import {
  DiskEmbeddingCache,
  EmbeddingClient as SharedEmbeddingClient,
  cosineSimilarity,
  resolveEmbeddingEnv,
  type EmbeddingEnvConfig
} from "@persona-memory/embedding";

export { cosineSimilarity, resolveEmbeddingEnv, type EmbeddingEnvConfig };

export interface EmbeddingClientOptions {
  config: EmbeddingEnvConfig;
  cacheDir: string;
  fetchImpl?: typeof fetch;
}

// Batch embedding client bound to the eval disk cache; same behavior and cache-key format as the
// pre-extraction implementation (existing eval/cache/embeddings entries stay valid).
export class EmbeddingClient extends SharedEmbeddingClient {
  constructor(options: EmbeddingClientOptions) {
    super({
      config: options.config,
      cache: new DiskEmbeddingCache(options.cacheDir),
      ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl })
    });
  }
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
