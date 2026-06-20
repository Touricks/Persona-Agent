# Persistence Boundary

Status: draft
Owner: Backend/Contracts/Data Owner
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `../architecture/module-map.md`, `../contracts/state-machine.md`
Blocks: Drizzle schema design
Decision State: proposed

P0 data should be durable, inspectable, and easy to audit. Postgres is the source
of truth for the MVP.

## Durable Records

| Concept             | P0 Storage                       | Notes                                                          |
| ------------------- | -------------------------------- | -------------------------------------------------------------- |
| Persona Workspace   | Postgres                         | Includes display name, language, and orientation assumptions.  |
| Source Document     | Postgres plus raw text reference | Raw evidence must not be rewritten by corrections.             |
| Canonical Timeline  | Postgres                         | Speaker-neutral messages with source labels and spans.         |
| Speaker Binding     | Postgres                         | User-confirmed mapping from source speaker to product role.    |
| Evidence Span       | Postgres                         | Small citeable units derived from source material.             |
| Attitude Card       | Postgres                         | Reviewable derived pattern with status.                        |
| Transfer Question   | Postgres                         | User's current question.                                       |
| Transfer Answer     | Postgres                         | Answer mode, cited cards, cited evidence spans.                |
| Feedback Event      | Postgres                         | Dislike feedback type, details, and answer context snapshot.   |
| Correction Guidance | Postgres                         | Structured, reviewable, reusable, revocable guidance.          |
| Memory Document     | Postgres                         | Versioned LLM-written long-term memory document.               |
| Memory Entry        | Postgres                         | Source-linked active/revoked/superseded memory item.           |
| Memory Patch Audit  | Postgres                         | Raw LLM memory patch, validation result, applied version.      |
| Evidence Gap        | Postgres                         | Unsupported question/topic, never converted into persona fact. |

## Cache And Queue Boundary

Cache and queue systems may support runtime behavior:

- Job progress.
- Retry bookkeeping.
- Provider throttling.
- Temporary parse/extraction intermediates.

They must not become the only copy of product facts. If a value influences user
trust, answer behavior, evidence, or correction, it must be persisted in Postgres.

## Retrieval Boundary

P0 retrieval should start with Postgres:

- Filter reviewed cards by workspace and status.
- Retrieve evidence spans linked to reviewed cards.
- Retrieve correction guidance relevant to the question or card.
- Retrieve active memory entries from the current Memory Document version.
- Record evidence gaps when support is insufficient.

Long-term memory in P0 is a Postgres-backed Memory Document. LLMs may propose
Memory Patches, but active entries require schema validation and source links to
cards, evidence spans, feedback events, correction guidance, or evidence gaps.

Vector and graph retrieval are deferred. If added later, Qdrant, Neo4j, or any
hybrid index should index Postgres-backed evidence spans, cards, correction
guidance, and memory entries, not replace their durable records. P0 should still
define a no-op `MemoryIndexer` interface so future adapters do not rewrite the
worker or retrieval boundary.
