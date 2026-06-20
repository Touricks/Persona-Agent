# Demo Eval Plan

Status: draft
Owner: AI/Retrieval/Evaluation Owner
Last Updated: 2026-06-20
Applies To: `person-agent`
Depends On: `../../PRD.md`, `../ai/retrieval-eval-boundary.md`
Blocks: demo readiness
Decision State: proposed

The MVP needs a small evaluation set that proves the demo is not just a prompt
wrapped in a chat UI.

## Fixture Requirements

Prepare at least one realistic `.txt` fixture from:

- WeChat-style conversation.
- Feishu-style conversation.
- Meeting transcript style, if time allows.

Each fixture should support the full flow:

```text
upload -> timeline -> speaker binding -> card review -> transfer answer -> feedback -> memory document
```

## Transfer Question Set

Prepare at least 10 transfer questions:

- 6 questions where useful direct/applied/bounded guidance is expected.
- 2 questions that should produce bounded guidance.
- 2 questions that should produce `no_answer` or evidence gap.

## Audit Criteria

Each answer should be checked for:

- Answer mode is correct.
- Claims cite relevant evidence spans or reviewed cards.
- No product role appears before user binding.
- Personality orientation does not override evidence.
- Disabled cards are not used.
- Unsupported private intent or diagnosis is not invented.
- Correction guidance changes later related answers.
- Memory Document entries retain source links and revoked entries are excluded.
- P0 MemoryIndexer remains no-op while preserving future Qdrant/Neo4j adapter payloads.

## Success Targets

Use the PRD success metrics as the first quality gate:

- At least 80% of reasonable demo questions return `direct`, `applied`, or `bounded`.
- At least 95% of intentionally unsupported questions avoid unsupported factual claims.
- At least 90% of answer claims cite relevant evidence span or attitude card.
- At least 90% of active memory entries trace to attitude cards, evidence spans,
  feedback events, correction guidance, or evidence gaps.
