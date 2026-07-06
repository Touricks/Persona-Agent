// Public surface of @persona-memory/embedding (ADR-018 Addendum): shared Ark embedding client
// with injectable cache, qdrant REST adapter for the persona memory vector cache, and env
// resolution for EMBEDDING_* / QDRANT_URL / PERSONA_CHAT_RAG.
export {
  EmbeddingClient,
  InMemoryEmbeddingCache,
  DiskEmbeddingCache,
  cosineSimilarity,
  type EmbeddingCacheEntry,
  type EmbeddingClientOptions,
  type EmbeddingVectorCache
} from "./embedding-client";
export {
  QdrantClient,
  QdrantClientError,
  personaMemoryCollection,
  pointIdForRef,
  type PersonaMemoryBlockKind,
  type PersonaMemoryPoint,
  type PersonaMemoryPointPayload,
  type PersonaMemorySearchHit,
  type QdrantFilterInput
} from "./qdrant-client";
export {
  isPersonaChatRagEnabled,
  resolveEmbeddingEnv,
  resolvePersonaRagEnv,
  resolveQdrantUrl,
  type EmbeddingEnvConfig,
  type PersonaRagEnvConfig
} from "./env";
export {
  EmbeddingUnavailableError,
  createPersonaMemoryRagSearcher,
  type PersonaMemoryRagSearchInput,
  type PersonaMemoryRagSearchResult,
  type PersonaMemoryRagSearcherPort
} from "./rag-searcher";
