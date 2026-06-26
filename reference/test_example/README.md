# Personality Memory Index Test Examples

This directory contains synthetic test fixtures for the personality assessment
and personality-memory paths. Target-learning transcripts are career-interview
style conversations with at least 50 speaker turns. Self-assessment transcripts
are shorter user-owned chat snippets used to generate personalized short-answer
questions.

## Purpose

The target-learning product loop for these examples is:

1. The user creates or binds a workspace with self-declared MBTI/OCEAN and an
   expected target MBTI/OCEAN learning direction.
2. Source career-interview evidence is imported and speakers are bound.
3. An LLM extracts information along the selected personality dimensions:
   MBTI four axes, OCEAN five traits, or a combined view.
4. An LLM writes source-linked memory entries with `embeddingText` and
   `graphHints` that support personality-dimension retrieval.
5. Transfer answers use the difference between the user's declared orientation
   and the target's evidence-backed behavior to produce targeted advice.

The self-assessment product loop is:

1. The user uploads their own chat content and confirms which speaker represents
   them.
2. A fixed MBTI/OCEAN dimension blueprint guarantees coverage of MBTI four axes
   and OCEAN five traits.
3. The system generates personalized short-answer questions from uploaded chat
   situations instead of shipping fixed questions as the final deliverable.
4. The user answers 9 core questions, with at most 3 adaptive follow-ups for
   low-confidence dimensions.
5. The system outputs a full MBTI type plus OCEAN 0-100 scores with confidence,
   evidence, counter-evidence, and a non-clinical disclaimer.

## Files

- `personality-memory-index-cases.json`: machine-readable cases for LLM memory
  patch, observable dimension signals, index metadata, retrieval queries,
  comparative advice targets, and negative assertions.
- `self-assessment-personality-cases.json`: machine-readable cases for
  personalized question generation, user answers, answer-derived signals, final
  MBTI/OCEAN profile results, evidence, counter-evidence, and negative
  assertions.
- `transcripts/*.txt`: raw source snippets for parser and binding tests.

## Fixture Rules

- MBTI/OCEAN fields are user-provided assumptions.
- A memory entry must never be created from orientation alone.
- Every expected memory entry must have at least one source reference and at
  least one cited evidence span.
- `embeddingText` should include behavior, source evidence, and personality
  index tags so future vector or graph adapters can retrieve by trait-oriented
  questions.
- When orientation conflicts with evidence, the index should preserve a conflict
  note instead of silently rewriting evidence.
- Future MBTI/OCEAN qualification must be based on repeated interview-content
  signals with confidence and counter-evidence, not speaker self-judgment.
- A self-assessment result may output a full MBTI type and OCEAN scores, but it
  must include confidence, evidence, counter-evidence, and a non-clinical
  boundary statement.
- Generated questions must be grounded in uploaded chat contexts while covering
  the fixed MBTI/OCEAN dimension blueprint.
