# Research: Judgment Transfer Console MVP

## Decision: Keep P0 inside the independent TypeScript product shell

**Rationale**: `person-agent/` is governed as an independent TypeScript Spec Kit
implementation. The PRD names Next.js, Hono, Zod, Drizzle/Postgres, MUI, Vitest,
and Playwright as the P0 shell. This keeps the three-person MVP small and avoids
silently depending on parent Python, GraphRAG, Neo4j, Qdrant, or legacy modules.

**Alternatives considered**: Reusing parent Python memory/persona modules was
rejected for P0 because it would blur ownership and import historical runtime
assumptions into the restart. Adding Python evidence-memory services is deferred
to P1/P2.

## Decision: Use `apps/` for deployable runtimes and `packages/` for shared contracts and policy

**Rationale**: The existing monorepo already has `apps/web`, `apps/api`,
`apps/worker`, `packages/contracts`, `packages/db`, `packages/persona-core`, and
`packages/ui`. This aligns with the three owner model: frontend/product,
backend/contracts/data, and AI/retrieval/eval.

**Alternatives considered**: A single app would be faster initially but would hide
contract boundaries. Four owner-specific top-level folders were rejected because
cache/database is not a separate P0 product owner; it is part of backend/data
runtime support.

## Decision: Put shared runtime shapes in `packages/contracts`

**Rationale**: Workflow status, answer modes, API DTOs, job payloads, and UI view
models are cross-owner boundaries. Zod contracts let API, worker, web, and tests
share the same validation vocabulary before route or UI code depends on it.

**Alternatives considered**: Ad hoc TypeScript types in each app were rejected
because they invite drift between web, API, and worker. OpenAPI-only contracts are
useful later but should be generated or mapped from source Zod contracts for P0.

## Decision: Use Postgres/Drizzle as P0 source of truth and retrieval substrate

**Rationale**: The PRD explicitly says Postgres/Drizzle should persist source
documents, timelines, bindings, evidence spans, cards, answers, and corrections.
Postgres-backed retrieval is enough for the first demo and keeps evidence records
inspectable.

**Alternatives considered**: Qdrant and Neo4j were rejected for P0 because the PRD
defers them until the core demo loop is stable. Cache-only or queue-only facts are
rejected because corrections and citations need durable auditability.

## Decision: Use LLM-written Memory Documents for P0 long-term memory

**Rationale**: The MVP does not need graph or vector infrastructure to prove
long-term memory. It needs a durable, inspectable layer that can preserve useful
judgment patterns, correction guidance, and evidence gaps across sessions. The
`s09_memory` reference demonstrates a lightweight approach: a memory index,
Markdown memory files, LLM selection, post-turn extraction, and periodic
consolidation. Persona Agent should adapt that idea with stronger product
governance: LLMs write structured Memory Patches, Zod validates them, and
Postgres persists Memory Document versions and source-linked entries.

**Alternatives considered**: Qdrant vector memory was rejected for P0 because
semantic recall is not the first trust bottleneck. Neo4j or Graphiti-style graph
memory was rejected for P0 because entity/relation extraction would add a second
unverified derivation layer. Plain Markdown files as the only source of truth
were rejected because product memory needs revocation, source links, version
history, and API/test frontend audit.

## Decision: Keep MemoryIndexer interface-first with a P0 no-op adapter

**Rationale**: Future Qdrant or Neo4j integration should consume active,
source-linked Memory Entries rather than own product truth. A no-op P0 adapter
lets worker jobs and answer-generation code call the indexing boundary without
requiring vector or graph services during the demo.

**Alternatives considered**: Hard-coding Postgres retrieval only was rejected
because it would make later vector/graph insertion a cross-cutting refactor.
Running Qdrant or Neo4j in P0 was rejected because it increases infrastructure
surface before evidence, correction, and `/test` audit loops are stable.

## Decision: Treat cache and queue systems as runtime support, not product truth

**Rationale**: BullMQ or equivalent queue infrastructure can support parsing,
extraction, answer generation, retries, and progress states. Any user-trust
artifact must still be persisted in Postgres.

**Alternatives considered**: A dedicated cache module was rejected for P0 because
it would overstate cache as a product owner. Direct synchronous LLM calls for all
steps were rejected because parsing/extraction/provider retries need job status.

## Decision: Use MUI for all new or materially changed form surfaces

**Rationale**: The constitution and PRD make MUI mandatory for P0 form controls,
menus, click/loading/error states, and transfer/reorder/compare interactions. The
demo depends on careful review states, so consistent component semantics matter.

**Alternatives considered**: Native controls were rejected as noncompliant for new
forms. A custom design system was rejected because it is unnecessary for a
three-week MVP.

## Decision: Keep retrieval evidence-first with answer modes

**Rationale**: Transfer answers must distinguish direct evidence, applied
guidance, bounded guidance, and no-answer. The answer policy should retrieve
reviewed cards and their evidence spans first, apply correction guidance, and only
then ask a provider to compose the response.

**Alternatives considered**: Raw chat-history QA was rejected because the product
promise is evidence -> reviewed card -> new problem guidance. Persona prompt
style overrides were rejected because they can override evidence.

## Decision: Use a small fixture eval set for demo readiness

**Rationale**: The PRD gives measurable success targets. A small set of at least
10 transfer questions is enough to audit answer modes, citation coverage,
unsupported claim behavior, and correction effects before implementation expands.

**Alternatives considered**: Full benchmark automation was rejected for P0 because
the team needs an auditable demo loop first. Manual-only demo confidence was
rejected because unsupported persona claims are the highest risk.
