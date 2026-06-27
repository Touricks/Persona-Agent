# Implementation Notes: Phase 1 Setup

## Scope

Phase 1 prepares the implementation runway for the v8 evidence-grounded persona
memory roadmap. It does not implement runtime ingestion, provider calls, DB
repositories, worker jobs, or UI flows yet.

## Product Source Summary

The active product source defines Persona Agent v8 as a pipeline that converts
user-provided conversations into canonical conversation evidence, extracts
local CandidateObservation records from deterministic Evidence Windows, validates
quotes and identity boundaries, and persists only validated EvidenceRef,
ObservationRecord, and PersonEvidenceIndex records before aggregation.

The durable read side is a five-domain PersonaDocument assembled from a
specific person and personaCommitId. Each source merge, user correction, pattern
disable, or restore action must create an immutable PersonaRepositoryCommit and
PersonaSnapshot. Historical EvidenceRef, ObservationRecord, snapshot, and
commit records are never rewritten in place.

## P0 Runtime Boundary

- Source input supports Feishu text and canonical JSONL.
- Feishu text is converted before downstream modules consume it.
- Canonical timeline generation is speaker-neutral and preserves source span,
  reply data, parser quality, and stable message identity.
- PersonEntity identity is separate from Analysis Lens roles.
- SpeakerPersonBinding may bind to an existing person, create a new person,
  mark unknown, or ignore.
- CandidateObservation is provider-proposed local evidence only, not formal
  memory.
- EvidenceRef is created only after quote and message validation.
- ObservationRecord is created only after schema, numeric, evidence, identity,
  and domain-boundary checks pass.
- PersonaDocument must not consume CandidateObservation directly.
- Persona-grounded Answer must pin personaCommitId and return direct, applied,
  bounded, or no_answer.

## P0 Non-Goals To Preserve

- No clinical diagnosis, MBTI, Big Five, or numerical personality scoring as a
  fact model.
- No vector DB, graph DB, simulation engine, reward training, DynamicContext, or
  DerivedPersonalityView in P0 implementation.
- No arbitrary source replay, branch, rebase, cherry-pick, or history rewrite.
- No provider-generated confidence, stability, timeScope, dimension, subject
  person id, or generated object id in persisted observations.

## Phase 1 Completion Notes

This phase creates planning notes, reference notes, provider constraints,
fixture files, and validation script entries. Provider availability is not
checked in Phase 1 because provider-backed implementation starts in Phase 2 with
`scripts/check-provider-health.mjs`.

## Phase 2 Provider Availability Check

Command: `pnpm check:provider`

Result: `provider-healthy`

Date: 2026-06-27

The check used the active `.env.local` / process environment and completed
against the configured Responses API provider. No provider-backed implementation
has been started yet, but later provider-backed tasks may proceed while this
configuration remains healthy.
