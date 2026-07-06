// Minimal qdrant REST adapter for the persona memory vector cache (ADR-018): one collection,
// entry-level points with backend-owned payloads, deterministic UUID point ids derived from
// refIds so re-indexing the same entry upserts instead of duplicating. No SDK dependency — the
// handful of REST calls used here are stable across qdrant 1.x.
import { createHash } from "node:crypto";

export const personaMemoryCollection = "persona_memory";

export type PersonaMemoryBlockKind = "relationship_entry" | "topic_entry" | "decision_record";

// Payload contract per ADR-018 Consequences; locator fields let the read side fetch the parent
// profile block row (counterpart / topic key / decision record key) without a second lookup.
export interface PersonaMemoryPointPayload {
  workspaceId: string;
  targetRoleId: string;
  personaCommitId: string;
  blockKind: PersonaMemoryBlockKind;
  refId: string;
  contentHash: string;
  modelId: string;
  counterpartRoleId?: string;
  topicKey?: string;
  [key: string]: unknown;
}

export interface PersonaMemoryPoint {
  id: string;
  vector: number[];
  payload: PersonaMemoryPointPayload;
}

export interface PersonaMemorySearchHit {
  refId: string;
  score: number;
  payload: PersonaMemoryPointPayload;
}

export interface QdrantFilterInput {
  workspaceId: string;
  targetRoleId: string;
  personaCommitId: string;
  blockKind?: PersonaMemoryBlockKind;
}

export class QdrantClientError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "QdrantClientError";
    this.status = status;
  }
}

// Derives a deterministic UUID-format point id from a persona commit-scoped ref key.
export function pointIdForRef(personaCommitId: string, refId: string): string {
  const digest = createHash("sha256").update(`${personaCommitId}\n${refId}`, "utf8").digest("hex");

  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}`;
}

export class QdrantClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: { baseUrl: string; fetchImpl?: typeof fetch }) {
    this.baseUrl = options.baseUrl.replace(/\/$/u, "");
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  // Fast liveness probe used by the read side before choosing the RAG branch.
  async healthCheck(timeoutMs = 1500): Promise<boolean> {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/collections`, {
        method: "GET",
        signal: AbortSignal.timeout(timeoutMs)
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  // Creates the collection when absent (cosine distance, fixed vector size).
  async ensureCollection(collection: string, vectorSize: number): Promise<void> {
    const existing = await this.request("GET", `/collections/${collection}`, undefined, [404]);
    if (existing !== undefined) {
      return;
    }
    await this.request("PUT", `/collections/${collection}`, {
      vectors: { size: vectorSize, distance: "Cosine" }
    });
  }

  // Upserts entry-level points (idempotent by deterministic point id).
  async upsertPoints(collection: string, points: readonly PersonaMemoryPoint[]): Promise<void> {
    if (points.length === 0) {
      return;
    }
    await this.request("PUT", `/collections/${collection}/points?wait=true`, {
      points: points.map((point) => ({ id: point.id, vector: point.vector, payload: point.payload }))
    });
  }

  // Vector search scoped by workspace/role/commit (and optionally one block kind).
  async searchPoints(
    collection: string,
    vector: number[],
    filter: QdrantFilterInput,
    limit: number
  ): Promise<PersonaMemorySearchHit[]> {
    const body = (await this.request("POST", `/collections/${collection}/points/search`, {
      vector,
      limit,
      with_payload: true,
      filter: buildQdrantFilter(filter)
    })) as { result?: Array<{ score: number; payload?: PersonaMemoryPointPayload }> };

    return (body.result ?? [])
      .filter((hit) => hit.payload !== undefined)
      .map((hit) => ({ refId: String(hit.payload?.refId ?? ""), score: hit.score, payload: hit.payload as PersonaMemoryPointPayload }));
  }

  // Counts points matching the filter (acceptance invariant: count == document entry count).
  async countPoints(collection: string, filter: QdrantFilterInput): Promise<number> {
    const body = (await this.request("POST", `/collections/${collection}/points/count`, {
      exact: true,
      filter: buildQdrantFilter(filter)
    })) as { result?: { count?: number } };

    return body.result?.count ?? 0;
  }

  // Retrieves existing point ids from a candidate list (incremental skip of unchanged entries).
  async retrieveExistingIds(collection: string, ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const body = (await this.request("POST", `/collections/${collection}/points`, {
      ids: [...ids],
      with_payload: false,
      with_vector: false
    })) as { result?: Array<{ id: string | number }> };

    return new Set((body.result ?? []).map((point) => String(point.id)));
  }

  // Sends one REST request; tolerated statuses return undefined instead of throwing.
  private async request(method: string, path: string, body?: unknown, tolerateStatuses: number[] = []): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    } catch (error) {
      throw new QdrantClientError(`qdrant request failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (tolerateStatuses.includes(response.status)) {
      return undefined;
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new QdrantClientError(`qdrant ${method} ${path} returned ${response.status}: ${detail.slice(0, 200)}`, response.status);
    }

    return response.json();
  }
}

// Builds the payload filter matching the scoped persona memory slice.
function buildQdrantFilter(filter: QdrantFilterInput): Record<string, unknown> {
  const must: Array<Record<string, unknown>> = [
    { key: "workspaceId", match: { value: filter.workspaceId } },
    { key: "targetRoleId", match: { value: filter.targetRoleId } },
    { key: "personaCommitId", match: { value: filter.personaCommitId } }
  ];
  if (filter.blockKind !== undefined) {
    must.push({ key: "blockKind", match: { value: filter.blockKind } });
  }

  return { must };
}
