# AI Retrieval And Eval Boundary

Status: draft
Owner: AI/Retrieval/Evaluation Owner
Last Updated: 2026-06-20
Applies To: `apps/worker`, `packages/persona-core`
Depends On: `../../PRD.md`, `../contracts/state-machine.md`, `../data/persistence-boundary.md`
Blocks: parser, extraction, retrieval, and eval implementation
Decision State: proposed

This boundary protects the core promise: evidence first, then reviewed judgment
patterns, then bounded application to a new problem.

## AI-Owned Policies

- Parser policy for WeChat-style, Feishu-style, and meeting transcript `.txt`.
- Speaker-neutral normalization policy.
- Evidence span segmentation policy.
- Attitude-card extraction schema and prompt policy.
- Retrieval policy over reviewed cards and evidence spans.
- Answer-mode policy.
- No-answer and bounded-guidance policy.
- Correction guidance policy.
- Memory Patch prompt, schema, and validation policy.
- MemoryRetriever policy over active source-linked Memory Document entries.
- MemoryIndexer interface policy, with P0 no-op adapter and future Qdrant/Neo4j adapters.
- Demo eval questions and manual audit rubric.

## Non-Negotiable Rules

- Normalization must preserve source speaker labels without assigning product roles.
- `ideal_role`, `user`, and `others` are user-confirmed role bindings.
- Attitude cards require support evidence and support type.
- Disabled cards cannot be used in transfer answers.
- MBTI/OCEAN inputs are subjective orientation assumptions, not evidence facts.
- Unsupported questions should produce `bounded`, `no_answer`, or evidence gaps, not invented claims.
- LLM-written memory must be applied only through validated Memory Patch output.
- Active memory entries must retain source references and cannot override source
  evidence, disabled cards, no-answer policy, revoked correction guidance, or
  revoked memory entries.
- `embeddingText` and `graphHints` are future indexing payloads, not active P0
  retrieval infrastructure.

## Runtime Placement

Use `packages/persona-core` for deterministic policy and schema helpers.
Use `apps/worker` for jobs that run parsing, extraction, memory patch writing,
retrieval, answer generation, or eval execution.

Provider-specific code should stay behind a boundary so the MVP can switch between
Ark or compatible LLM APIs without rewriting product contracts.

Memory selection in P0 should follow the lightweight document/index approach:
retrieve active Postgres-backed entries and use LLM or deterministic policy to
select relevant entries within a strict budget. Vector or graph retrieval can be
added later behind MemoryIndexer and MemoryRetriever adapters.
