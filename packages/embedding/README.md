# @persona-memory/embedding

Shared embedding + vector-store runtime for Persona Chat RAG and the eval-harness (ADR-018 with Addendum: Ark embedding endpoint + docker qdrant; the earlier local-model/sidecar half was rescinded).

## Code files

- `src/embedding-client.ts`: batch `EmbeddingClient` against the Ark multimodal embedding endpoint (`EMBEDDING_*`), content-addressed cache keys `sha256(endpointId\ntext)`; the cache is an injectable strategy — `InMemoryEmbeddingCache` (default; product runtime, zero filesystem writes) or `DiskEmbeddingCache` (injected by eval-harness at `eval/cache/embeddings/`, byte-compatible with pre-extraction entries). Also exports `cosineSimilarity` and `embedOne` for the chat RAG query path.
- `src/qdrant-client.ts`: minimal qdrant REST adapter (no SDK dependency): `ensureCollection` (cosine), idempotent `upsertPoints` with deterministic UUID `pointIdForRef(personaCommitId, refId)`, scoped `searchPoints`/`countPoints` (workspaceId/targetRoleId/personaCommitId [+ blockKind] payload filter), `retrieveExistingIds` (incremental skip), `healthCheck`. Payload contract per ADR-018: `{workspaceId, targetRoleId, personaCommitId, blockKind, refId, contentHash, modelId, counterpartRoleId?, topicKey?}`.
- `src/env.ts`: `resolveEmbeddingEnv` / `resolveQdrantUrl` / `isPersonaChatRagEnabled` (`PERSONA_CHAT_RAG`, default off) / `resolvePersonaRagEnv`; process.env first, repo-root `.env.local` fallback.
- `src/embedding.test.ts`: cache-strategy injection tests (mocked external endpoint — true boundary) + real-qdrant roundtrip against the compose service (isolated random collection).

## Business logic

- Vectors are a rebuildable cache: never part of the persona document hash; entry-level granularity (relationship entry / topic entry / decision record).
- Degrade discipline: callers must fall back to non-RAG retrieval when embedding/qdrant is unavailable (trace `fallbackReason=embedding_unavailable`), never mock.

## Dependencies

- None at runtime (node builtins + fetch). Dev: vitest.

## Consumers

- `packages/eval-harness` (`src/embedding-client.ts` adapter injecting the disk cache; keeps its historical export surface).
- `apps/worker` (post-`savePersonaVersion` embedding indexing + backfill/reconcile CLI).
- `packages/db` (Persona Chat read repository RAG branch: query embedding + qdrant top-k), wired by app composition roots.
