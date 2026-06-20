# ADR-0002: Memory Document Boundary

Status: accepted
Owner: Project team
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `../../PRD.md`, `../data/persistence-boundary.md`
Blocks: memory schema, worker jobs, retrieval policy, `/test` audit implementation
Decision State: accepted

## Context

The MVP needs long-term correction and learning memory, but the team does not
want P0 to depend on Qdrant, Neo4j, GraphRAG, Mem0, Letta, or Graphiti runtime
infrastructure. The product still needs remembered feedback and reviewed patterns
to influence later answers in an auditable way.

`reference/external_material/s09_memory/` demonstrates a lightweight pattern:
keep an index, load relevant memory documents on demand, let the LLM extract new
memory after turns, and periodically consolidate. Persona Agent needs the same
spirit, but with product-grade source links, validation, and revocation.

## Decision

P0 long-term memory is a Postgres-backed Memory Document:

- LLM writes a structured Memory Patch.
- `packages/contracts` validates the patch before application.
- `packages/db` persists Memory Document versions, entries, and patch application
  audits.
- Active Memory Entries must cite source records such as attitude cards, evidence
  spans, feedback events, correction guidance, or evidence gaps.
- `packages/persona-core` owns memory retrieval policy and the MemoryIndexer
  interface.
- P0 MemoryIndexer is a no-op adapter.
- Qdrant, Neo4j, and graph/vector retrieval adapters are future projections, not
  P0 sources of truth.

## Consequences

- Memory can influence future answers without rewriting source evidence.
- `/test` must expose Memory Document versions, source links, revoked entries,
  patch failures, and replay-check behavior.
- Every active memory entry needs `embeddingText`; `graphHints` can be present as
  future projection metadata.
- Revoked or superseded memory entries must not affect later answers.
- Vector or graph databases can be added later by implementing adapters without
  changing the durable product contract.
