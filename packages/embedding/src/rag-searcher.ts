// Persona memory RAG searcher (ADR-018/E4): one query embedding + one scoped qdrant top-k per
// call. Shaped structurally after the db package's PersonaMemoryRagSearcher port so packages/db
// stays free of an embedding dependency; app composition roots build this and inject it when
// PERSONA_CHAT_RAG=on. Any failure here surfaces as EmbeddingUnavailableError — the repository
// degrades to the non-RAG branch with trace fallbackReason=embedding_unavailable, never mocks.
import { EmbeddingClient } from "./embedding-client";
import { resolvePersonaRagEnv } from "./env";
import { QdrantClient, personaMemoryCollection, type PersonaMemoryBlockKind } from "./qdrant-client";

export class EmbeddingUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingUnavailableError";
  }
}

export interface PersonaMemoryRagSearchInput {
  workspaceId: string;
  targetRoleId: string;
  personaCommitId: string;
  blockKind: PersonaMemoryBlockKind;
  query: string;
  limit: number;
}

export interface PersonaMemoryRagSearchResult {
  embeddingEndpointId: string;
  hits: Array<{ refId: string; score: number; counterpartRoleId?: string; topicKey?: string }>;
}

export interface PersonaMemoryRagSearcherPort {
  search(input: PersonaMemoryRagSearchInput): Promise<PersonaMemoryRagSearchResult>;
}

// Builds the searcher from EMBEDDING_* / QDRANT_URL env; undefined when not configured.
export function createPersonaMemoryRagSearcher(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  options: { collection?: string } = {}
): PersonaMemoryRagSearcherPort | undefined {
  const config = resolvePersonaRagEnv(repoRoot, env);
  if (config === undefined) {
    return undefined;
  }
  const collection = options.collection ?? personaMemoryCollection;
  const embeddingClient = new EmbeddingClient({ config: config.embedding });
  const qdrantClient = new QdrantClient({ baseUrl: config.qdrantUrl });

  return {
    async search(input) {
      try {
        const vector = await embeddingClient.embedOne(input.query);
        const hits = await qdrantClient.searchPoints(
          collection,
          vector,
          {
            workspaceId: input.workspaceId,
            targetRoleId: input.targetRoleId,
            personaCommitId: input.personaCommitId,
            blockKind: input.blockKind
          },
          input.limit
        );
        return {
          embeddingEndpointId: embeddingClient.endpointId,
          hits: hits.map((hit) => ({
            refId: hit.refId,
            score: hit.score,
            ...(hit.payload.counterpartRoleId === undefined ? {} : { counterpartRoleId: hit.payload.counterpartRoleId }),
            ...(hit.payload.topicKey === undefined ? {} : { topicKey: hit.payload.topicKey })
          }))
        };
      } catch (error) {
        throw new EmbeddingUnavailableError(error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200));
      }
    }
  };
}
